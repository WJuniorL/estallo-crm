import { beforeAll, describe, expect, it } from "vitest";

import { countAs, sql, writeCountAs } from "./gov-helpers";

/**
 * 0761 — CONFIGURAÇÃO DE FUNIL: salvamento atômico, regras entre funis e cópia de lead.
 *
 * Três promessas, medidas no banco que o clone recebe:
 *  1. `crm_agent_stage_rules` isola organizações (RLS por JWT) e a trilha de execuções é só leitura;
 *  2. `fn_pipeline_apply_config` grava TUDO ou NADA — recusa deixa o funil intacto, e a transferência
 *     de leads confere a contagem que a tela viu;
 *  3. `fn_agent_copiar_lead` é idempotente, preserva produtos e valor, e não copia cópia.
 */

const ORG_A = "0761aaaa-0000-4000-8000-000000000001";
const ORG_B = "0761bbbb-0000-4000-8000-000000000002";
const USER_A = "0761aaaa-1111-4000-8000-000000000001";
const USER_B = "0761bbbb-1111-4000-8000-000000000002";
const PIPE_A = "0761aaaa-2222-4000-8000-000000000001";
const PIPE_A2 = "0761aaaa-2222-4000-8000-000000000002";
const PIPE_B = "0761bbbb-2222-4000-8000-000000000001";
const st = (n: number, org = "aaaa") => `0761${org}-3333-4000-8000-00000000000${n}`;
// funil A: 1 Novo, 2 Proposta, 3 Ganho, 4 Perdido | funil A2: 5 Pós-venda, 6 Fechado, 7 Perdido | funil B: 1
const S = { novo: st(1), proposta: st(2), ganho: st(3), perdido: st(4), pos: st(5), pganho: st(6), pperdido: st(7), b1: st(1, "bbbb") };
const CONTATO = "0761aaaa-4444-4000-8000-000000000001";

const MOMENTOS = ["new", "contacted", "qualifying", "qualified", "negotiating", "won", "lost"];

/** Roda `corpo` num bloco que captura o erro: devolve "ok" ou "SQLSTATE:mensagem" (e desfaz o bloco inteiro em erro). */
function tentar(corpo: string): string {
  return sql(`
    create temp table if not exists _r(x text);
    truncate _r;
    do $$ begin
      ${corpo}
      insert into _r values ('ok');
    exception when others then
      insert into _r values (sqlstate || ':' || sqlerrm);
    end $$;
    select x from _r;
  `).split("\n").pop()!;
}

const regras = (over: Record<string, unknown> = {}) =>
  JSON.stringify(
    MOMENTOS.map((m) => ({ momento: m, acao: "none", dest_pipeline_id: null, dest_stage_id: null, ...((over[m] as object) ?? {}) })),
  );

const etapa = (id: string, nome: string, over: Record<string, unknown> = {}) => ({
  id,
  name: nome,
  color: "#2563eb",
  win_probability: null,
  expected_duration_hours: null,
  avisar_na_central: false,
  is_won: false,
  is_lost: false,
  archived: false,
  ...over,
});
/** Todas as etapas do funil A COMO ESTÃO NO BANCO (a função exige o conjunto inteiro), com ajustes por etapa. */
const CHAVE_DA_ETAPA: Record<string, string> = { [S.novo]: "novo", [S.proposta]: "proposta", [S.ganho]: "ganho", [S.perdido]: "perdido" };
const etapasDoFunilA = (over: Record<string, Record<string, unknown>> = {}) =>
  (
    JSON.parse(
      um(`select coalesce(json_agg(json_build_object('id', id, 'name', name, 'is_won', is_won, 'is_lost', is_lost, 'archived', is_archived) order by position), '[]'::json)
            from public.crm_stages where pipeline_id = '${PIPE_A}'`),
    ) as Array<{ id: string; name: string; is_won: boolean; is_lost: boolean; archived: boolean }>
  ).map((l) => etapa(l.id, l.name, { is_won: l.is_won, is_lost: l.is_lost, archived: l.archived, ...over[CHAVE_DA_ETAPA[l.id] ?? ""] }));

const pipeline = (over: Record<string, unknown> = {}) => ({
  vocabulary_won: "Ganho",
  vocabulary_lost: "Perdido",
  won_reasons: [],
  lost_reasons: [],
  won_reason_required: false,
  lost_reason_required: true,
  ...over,
});

/** Chama a função com a revisão ATUAL (a menos que `revisao` seja dada). */
function aplicar(payload: Record<string, unknown>, opts: { revisao?: string; funil?: string; org?: string } = {}): string {
  const funil = opts.funil ?? PIPE_A;
  const rev = opts.revisao ? `'${opts.revisao}'` : `public.fn_pipeline_revision('${funil}')`;
  const base = { deletes: [], moves: [], rules: JSON.parse(regras()), pipeline: pipeline(), ...payload };
  return tentar(`perform public.fn_pipeline_apply_config('${opts.org ?? ORG_A}', '${funil}',
      '${JSON.stringify(base).replace(/'/g, "''")}'::jsonb || jsonb_build_object('expected_revision', ${rev}), 'user');`);
}

const um = (consulta: string) => sql(consulta);

beforeAll(() => {
  sql(`
    insert into auth.users (id, email) values ('${USER_A}', 'cf-a@invariant.test'), ('${USER_B}', 'cf-b@invariant.test')
      on conflict (id) do nothing;
    insert into public.organizations (id, slug, legal_name, display_name) values
      ('${ORG_A}', 'cf-inv-a', 'Config Funil A', 'CF A'), ('${ORG_B}', 'cf-inv-b', 'Config Funil B', 'CF B')
      on conflict (id) do nothing;
    insert into public.user_organizations (user_id, organization_id, role, accepted_at) values
      ('${USER_A}', '${ORG_A}', 'admin', now()), ('${USER_B}', '${ORG_B}', 'admin', now())
      on conflict do nothing;
    insert into public.contacts (id, organization_id, display_name) values ('${CONTATO}', '${ORG_A}', 'Contato CF')
      on conflict (id) do nothing;
    insert into public.crm_pipelines (id, organization_id, name, slug) values
      ('${PIPE_A}', '${ORG_A}', 'Vendas', 'cf-vendas'), ('${PIPE_A2}', '${ORG_A}', 'Pós-venda', 'cf-pos'),
      ('${PIPE_B}', '${ORG_B}', 'Outro', 'cf-outro')
      on conflict (id) do nothing;
    insert into public.crm_stages (id, organization_id, pipeline_id, name, slug, position, is_won, is_lost, agent_stage_hint) values
      ('${S.novo}', '${ORG_A}', '${PIPE_A}', 'Novo', 'novo', 1000, false, false, null),
      ('${S.proposta}', '${ORG_A}', '${PIPE_A}', 'Proposta', 'proposta', 2000, false, false, null),
      ('${S.ganho}', '${ORG_A}', '${PIPE_A}', 'Ganho', 'ganho', 3000, true, false, 'won'),
      ('${S.perdido}', '${ORG_A}', '${PIPE_A}', 'Perdido', 'perdido', 4000, false, true, 'lost'),
      ('${S.pos}', '${ORG_A}', '${PIPE_A2}', 'Pós-venda', 'pos', 1000, false, false, null),
      ('${S.pganho}', '${ORG_A}', '${PIPE_A2}', 'Fechado', 'fechado', 2000, true, false, 'won'),
      ('${S.pperdido}', '${ORG_A}', '${PIPE_A2}', 'Perdido', 'perdido', 3000, false, true, 'lost'),
      ('${S.b1}', '${ORG_B}', '${PIPE_B}', 'Entrada', 'entrada', 1000, false, false, null)
      on conflict (id) do nothing;
  `);
});

describe("0761 · RLS das tabelas novas", () => {
  beforeAll(() => {
    sql(`
      insert into public.crm_agent_stage_rules (organization_id, pipeline_id, momento, acao, dest_pipeline_id, dest_stage_id)
        values ('${ORG_A}', '${PIPE_A}', 'qualified', 'copy', '${PIPE_A2}', '${S.pos}') on conflict do nothing;
    `);
  });

  it("controle positivo: o admin da organização lê a própria regra", () => {
    expect(countAs(USER_A, `select count(*) from public.crm_agent_stage_rules where organization_id = '${ORG_A}';`)).toBe(1);
  });

  it("a outra organização não lê a regra", () => {
    expect(countAs(USER_B, `select count(*) from public.crm_agent_stage_rules where organization_id = '${ORG_A}';`)).toBe(0);
  });

  it("a outra organização não escreve regra na organização alheia", () => {
    expect(
      writeCountAs(
        USER_B,
        `insert into public.crm_agent_stage_rules (organization_id, pipeline_id, momento, acao, dest_pipeline_id, dest_stage_id)
           values ('${ORG_A}', '${PIPE_A}', 'new', 'move', '${PIPE_A2}', '${S.pos}')`,
      ),
    ).toBe(0);
  });

  it("a regra não pode apontar para etapa de OUTRA organização (FK composta)", () => {
    expect(
      tentar(`insert into public.crm_agent_stage_rules (organization_id, pipeline_id, momento, acao, dest_pipeline_id, dest_stage_id)
        values ('${ORG_A}', '${PIPE_A}', 'new', 'move', '${PIPE_B}', '${S.b1}');`),
    ).toMatch(/^23503:/);
  });

  it("um momento por funil — a regra é única", () => {
    expect(
      tentar(`insert into public.crm_agent_stage_rules (organization_id, pipeline_id, momento, acao, dest_pipeline_id, dest_stage_id)
        values ('${ORG_A}', '${PIPE_A}', 'qualified', 'move', '${PIPE_A2}', '${S.pos}');`),
    ).toMatch(/^23505:/);
  });

  it("viewer não apaga nem altera a regra — a escrita é por comando, gerente+", () => {
    sql(`insert into auth.users (id, email) values ('0761aaaa-1111-4000-8000-000000000003', 'cf-viewer@invariant.test') on conflict (id) do nothing;
         insert into public.user_organizations (user_id, organization_id, role, accepted_at)
           values ('0761aaaa-1111-4000-8000-000000000003', '${ORG_A}', 'viewer', now()) on conflict do nothing;`);
    expect(writeCountAs('0761aaaa-1111-4000-8000-000000000003', `delete from public.crm_agent_stage_rules where organization_id = '${ORG_A}'`)).toBe(0);
    expect(writeCountAs('0761aaaa-1111-4000-8000-000000000003', `update public.crm_agent_stage_rules set acao = 'move' where organization_id = '${ORG_A}'`)).toBe(0);
    expect(countAs(USER_A, `select count(*) from public.crm_agent_stage_rules where organization_id = '${ORG_A}';`)).toBe(1);
  });

  it("a trilha de execuções é só do servidor: nem lida nem escrita pela sessão", () => {
    expect(
      um(`select has_table_privilege('authenticated', 'public.crm_agent_rule_executions', 'select')
              or has_table_privilege('anon', 'public.crm_agent_rule_executions', 'select')`),
    ).toBe('f');
    expect(() =>
      writeCountAs(
        USER_A,
        `insert into public.crm_agent_rule_executions (organization_id, source_lead_id, momento, acao, event_key)
           values ('${ORG_A}', gen_random_uuid(), 'new', 'copy', 'k')`,
      ),
    ).toThrow(/permission denied/);
  });

  it("as funções de escrita não estão expostas à anon/authenticated (cópia é só do servidor)", () => {
    const exp = um(`select count(*) from information_schema.routine_privileges
      where routine_schema='public' and routine_name='fn_agent_copiar_lead'
        and grantee in ('anon','authenticated','PUBLIC') and privilege_type='EXECUTE';`);
    expect(exp).toBe("0");
  });
});

describe("0761 · fn_pipeline_apply_config — tudo ou nada", () => {
  it("renomeia, cria etapa, reordena e transfere os leads de uma etapa arquivada, numa transação só", () => {
    // 12 leads na «Proposta»; ela será arquivada e os leads vão para o «Pós-venda» do OUTRO funil.
    um(`insert into public.crm_leads (organization_id, pipeline_id, stage_id, contact_id, title, position_in_stage)
          select '${ORG_A}', '${PIPE_A}', '${S.proposta}', '${CONTATO}', 'lead-transf-' || g, g * 1000 from generate_series(1, 12) g;`);
    const stages = etapasDoFunilA({ proposta: { archived: true }, novo: { name: "Entrada nova" } });
    stages.push({ ...etapa("x", "Qualificação"), id: null, temp_id: "novo-1", slug: "qualificacao" } as never);
    expect(
      aplicar({
        stages,
        moves: [{ stage_id: S.proposta, dest_pipeline_id: PIPE_A2, dest_stage_id: S.pos, expected_leads: 12 }],
      }),
    ).toBe("ok");
    expect(um(`select count(*) from public.crm_leads where stage_id = '${S.proposta}'`)).toBe("0");
    expect(um(`select count(*) from public.crm_leads where stage_id = '${S.pos}' and pipeline_id = '${PIPE_A2}'`)).toBe("12");
    expect(um(`select is_archived from public.crm_stages where id = '${S.proposta}'`)).toBe("t");
    expect(um(`select name from public.crm_stages where id = '${S.novo}'`)).toBe("Entrada nova");
    expect(um(`select count(*) from public.crm_stages where pipeline_id = '${PIPE_A}' and slug = 'qualificacao'`)).toBe("1");
    expect(
      um(`select count(*) from public.crm_lead_activities a join public.crm_leads l on l.id = a.lead_id
           where l.stage_id = '${S.pos}' and a.type = 'stage_changed'`),
    ).toBe("12");
  });

  it("recusa em PT422 quando falta a etapa de perda — e NADA muda", () => {
    const antes = um(`select string_agg(name, ',' order by position) from public.crm_stages where pipeline_id = '${PIPE_A}' and not is_archived`);
    const stages = etapasDoFunilA({ novo: { name: "Nome que não pode ficar" }, perdido: { is_lost: false } });
    expect(aplicar({ stages })).toMatch(/^PT422:/);
    expect(um(`select string_agg(name, ',' order by position) from public.crm_stages where pipeline_id = '${PIPE_A}' and not is_archived`)).toBe(antes);
  });

  it("revisão antiga é PT409 (outra pessoa salvou antes)", () => {
    expect(aplicar({ stages: etapasDoFunilA() }, { revisao: "revisao-velha" })).toMatch(/^PT409:/);
  });

  it("a contagem de leads que a tela viu precisa bater — senão recusa e nada se move", () => {
    um(`insert into public.crm_leads (organization_id, pipeline_id, stage_id, contact_id, title, position_in_stage)
          values ('${ORG_A}', '${PIPE_A}', '${S.novo}', '${CONTATO}', 'lead-contagem', 1000);`);
    const stages = etapasDoFunilA({ novo: { archived: true } });
    expect(
      aplicar({ stages, moves: [{ stage_id: S.novo, dest_pipeline_id: PIPE_A2, dest_stage_id: S.pos, expected_leads: 0 }] }),
    ).toMatch(/^PT409:/);
    expect(um(`select count(*) from public.crm_leads where stage_id = '${S.novo}'`)).toBe("1");
  });

  it("arquivar etapa com leads SEM transferência é recusado", () => {
    expect(aplicar({ stages: etapasDoFunilA({ novo: { archived: true } }) })).toMatch(/^PT4(09|22):/);
    expect(um(`select is_archived from public.crm_stages where id = '${S.novo}'`)).toBe("f");
  });

  it("não aceita funil de outra organização (o org_id vem do servidor, não do corpo)", () => {
    expect(aplicar({ stages: etapasDoFunilA() }, { org: ORG_B })).toMatch(/^PT404:/);
  });

  it("regra para OUTRO funil mora na tabela nova; regra no mesmo funil continua sendo o hint", () => {
    const rules = JSON.parse(
      regras({
        contacted: { acao: "move", dest_pipeline_id: PIPE_A2, dest_stage_id: S.pos },
        negotiating: { acao: "move", dest_pipeline_id: PIPE_A, dest_stage_id: S.proposta },
        won: { acao: "move", dest_pipeline_id: PIPE_A, dest_stage_id: S.ganho },
        lost: { acao: "move", dest_pipeline_id: PIPE_A, dest_stage_id: S.perdido },
      }),
    );
    // A «Proposta» foi arquivada no primeiro caso; restaura para servir de destino.
    expect(aplicar({ stages: etapasDoFunilA({ proposta: { archived: false } }), rules })).toBe("ok");
    const noFunil = um(`select acao || ':' || dest_stage_id from public.crm_agent_stage_rules where pipeline_id = '${PIPE_A}' and momento = 'contacted'`);
    expect(noFunil).toBe(`move:${S.pos}`);
    expect(um(`select count(*) from public.crm_agent_stage_rules where pipeline_id = '${PIPE_A}' and momento = 'negotiating'`)).toBe("0");
    expect(um(`select agent_stage_hint from public.crm_stages where id = '${S.proposta}'`)).toBe("negotiating");
  });

  it("voltar a «Não mover» apaga a regra e o hint", () => {
    expect(aplicar({ stages: etapasDoFunilA() })).toBe("ok");
    expect(um(`select count(*) from public.crm_agent_stage_rules where pipeline_id = '${PIPE_A}'`)).toBe("0");
    expect(um(`select count(*) from public.crm_stages where pipeline_id = '${PIPE_A}' and agent_stage_hint is not null and not is_won and not is_lost`)).toBe("0");
  });

  it("não deixa arquivar a etapa que OUTRO funil usa como destino de regra", () => {
    um(`insert into public.crm_agent_stage_rules (organization_id, pipeline_id, momento, acao, dest_pipeline_id, dest_stage_id)
          values ('${ORG_A}', '${PIPE_A2}', 'new', 'copy', '${PIPE_A}', '${S.proposta}') on conflict do nothing;`);
    const stages = etapasDoFunilA({ proposta: { archived: true } });
    expect(aplicar({ stages })).toMatch(/^PT409:.*destino de regras do agente/);
    expect(um(`select is_archived from public.crm_stages where id = '${S.proposta}'`)).toBe("f");
    um(`delete from public.crm_agent_stage_rules where pipeline_id = '${PIPE_A2}';`);
  });
});

describe("0761 · motivo da perda opcional por funil", () => {
  const perder = () =>
    tentar(`update public.crm_leads set stage_id = '${S.perdido}'
              where id = (select id from public.crm_leads where pipeline_id = '${PIPE_A}' and status = 'open' limit 1);`);

  it("padrão: perder sem motivo é recusado pelo banco (22023)", () => {
    expect(perder()).toMatch(/^22023:.*lost_reason_required/);
  });

  it("com lost_reason_required=false o funil aceita a perda sem motivo", () => {
    expect(aplicar({ stages: etapasDoFunilA(), pipeline: pipeline({ lost_reason_required: false }) })).toBe("ok");
    expect(perder()).toBe("ok");
    // desfaz o estado para os próximos casos
    expect(aplicar({ stages: etapasDoFunilA(), pipeline: pipeline({ lost_reason_required: true }) })).toBe("ok");
  });

  it("motivo informado continua tendo de estar na lista do funil", () => {
    // um card aberto novo: os casos acima já fecharam os anteriores
    um(`insert into public.crm_leads (organization_id, pipeline_id, stage_id, contact_id, title, position_in_stage)
          values ('${ORG_A}', '${PIPE_A}', '${S.novo}', '${CONTATO}', 'lead-motivo-invalido', 9000);`);
    expect(
      tentar(`update public.crm_leads set stage_id = '${S.perdido}', lost_reason = 'inventado'
                where id = (select id from public.crm_leads where pipeline_id = '${PIPE_A}' and status = 'open' limit 1);`),
    ).toMatch(/^22023:.*lost_reason_invalid/);
  });
});

describe("0761 · fn_agent_copiar_lead", () => {
  const LEAD = "0761aaaa-5555-4000-8000-000000000001";
  const copiar = (chave: string, lead = LEAD, org = ORG_A) =>
    um(`select public.fn_agent_copiar_lead('${org}', '${lead}', 'negotiating', '${chave}', '${S.pos}', null)::text;`);

  beforeAll(() => {
    sql(`
      insert into public.crm_leads (id, organization_id, pipeline_id, stage_id, contact_id, title, position_in_stage)
        values ('${LEAD}', '${ORG_A}', '${PIPE_A}', '${S.novo}', '${CONTATO}', 'Lead com produtos', 1000) on conflict (id) do nothing;
      insert into public.crm_lead_products (organization_id, lead_id, nome, quantidade, preco_unitario_cents, desconto_cents)
        select '${ORG_A}', '${LEAD}', 'Produto A', 2, 50000, 0 where not exists (select 1 from public.crm_lead_products where lead_id = '${LEAD}');
      insert into public.crm_lead_products (organization_id, lead_id, nome, quantidade, preco_unitario_cents, desconto_cents)
        select '${ORG_A}', '${LEAD}', 'Produto B', 1, 25000, 5000 where (select count(*) from public.crm_lead_products where lead_id = '${LEAD}') = 1;
    `);
  });

  it("o original (2×R$500 + R$250 − R$50 de desconto) vale R$ 1.200", () => {
    expect(um(`select value_cents from public.crm_leads where id = '${LEAD}'`)).toBe("120000");
  });

  it("copia com produtos, valor e vínculo ao original; o original não se move", () => {
    const r = JSON.parse(copiar("evento-1"));
    expect(r.copiado).toBe(true);
    const novo = r.lead_id as string;
    expect(um(`select stage_id || ':' || pipeline_id || ':' || copiado_de_lead_id from public.crm_leads where id = '${novo}'`)).toBe(
      `${S.pos}:${PIPE_A2}:${LEAD}`,
    );
    expect(um(`select value_cents from public.crm_leads where id = '${novo}'`)).toBe("120000");
    expect(um(`select count(*) from public.crm_lead_products where lead_id = '${novo}'`)).toBe("2");
    expect(um(`select stage_id from public.crm_leads where id = '${LEAD}'`)).toBe(S.novo);
    // a atividade existe nos DOIS lados
    expect(um(`select count(*) from public.crm_lead_activities where lead_id in ('${LEAD}', '${novo}') and payload ? 'momento'`)).toBe("2");
  });

  it("o mesmo evento reentregue (retry/duas entregas) não duplica", () => {
    const r = JSON.parse(copiar("evento-1"));
    expect(r).toMatchObject({ copiado: false, motivo: "ja_executado" });
    expect(um(`select count(*) from public.crm_leads where copiado_de_lead_id = '${LEAD}'`)).toBe("1");
  });

  it("outro evento (o card voltou a passar pelo momento) gera outra cópia", () => {
    expect(JSON.parse(copiar("evento-2")).copiado).toBe(true);
    expect(um(`select count(*) from public.crm_leads where copiado_de_lead_id = '${LEAD}'`)).toBe("2");
  });

  it("não copia cópia — corta o ciclo A→B→A", () => {
    const copia = um(`select id from public.crm_leads where copiado_de_lead_id = '${LEAD}' limit 1`);
    expect(JSON.parse(copiar("evento-3", copia))).toMatchObject({ copiado: false, motivo: "copia_de_copia" });
  });

  it("não copia lead de outra organização", () => {
    expect(JSON.parse(copiar("evento-4", LEAD, ORG_B))).toMatchObject({ copiado: false, motivo: "lead_inexistente" });
  });

  it("destino arquivado: recusa sem criar nada", () => {
    um(`update public.crm_stages set is_archived = true where id = '${S.pos}';`);
    try {
      expect(JSON.parse(copiar("evento-5"))).toMatchObject({ copiado: false, motivo: "destino_indisponivel" });
    } finally {
      um(`update public.crm_stages set is_archived = false where id = '${S.pos}';`);
    }
  });
});

describe("0762 · motivos de perda padrão", () => {
  const novo = (id: string, slug: string, settings?: string) =>
    um(`insert into public.crm_pipelines (id, organization_id, name, slug${settings ? ", settings" : ""})
          values ('${id}', '${ORG_A}', '${slug}', '${slug}'${settings ? `, '${settings}'::jsonb` : ""})
          on conflict (id) do nothing;
        select settings::text from public.crm_pipelines where id = '${id}'`).split("\n").pop()!;

  it("funil novo nasce exigindo motivo e com 6 motivos genéricos, sem repetir os canônicos", () => {
    const s = JSON.parse(novo("0762aaaa-2222-4000-8000-000000000001", "cf-padrao"));
    expect(s.lost_reason_required).toBe(true);
    expect(s.lost_reasons).toHaveLength(6);
    expect(s.lost_reasons.every((m: { label: string; categoria: string }) => m.label && m.categoria)).toBe(true);
    expect(s.lost_reasons.map((m: { label: string }) => m.label)).not.toContain("Preço");
  });

  it("quem já manda a própria lista e o booleano explícito (false) não é tocado", () => {
    const s = JSON.parse(
      novo("0762aaaa-2222-4000-8000-000000000002", "cf-proprio", '{"lost_reasons":["Só este"],"lost_reason_required":false}'),
    );
    expect(s.lost_reasons).toEqual(["Só este"]);
    expect(s.lost_reason_required).toBe(false);
  });

  it("lista vazia explícita num funil novo também recebe a lista genérica", () => {
    const s = JSON.parse(novo("0762aaaa-2222-4000-8000-000000000003", "cf-vazio", '{"lost_reasons":[]}'));
    expect(s.lost_reasons).toHaveLength(6);
  });

  it("a função do gatilho não é alcançável por anon/authenticated", () => {
    expect(
      um(`select has_function_privilege('anon', 'public.fn_pipeline_motivos_de_perda_padrao()', 'execute')
              or has_function_privilege('authenticated', 'public.fn_pipeline_motivos_de_perda_padrao()', 'execute')`),
    ).toBe("f");
  });
});
