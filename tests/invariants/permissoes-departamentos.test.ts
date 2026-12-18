import { beforeAll, describe, expect, it } from "vitest";

import { calcularPermissao, type EntradaDaPermissao } from "@/lib/permissoes/efetiva";

import { countAs, sql, writeCountAs } from "./gov-helpers";

/**
 * Spec 23 — departamentos e permissões individuais, medidos no banco como a sessão os vê (role `authenticated` +
 * `request.jwt.claims`, o mesmo caminho do PostgREST e do Realtime, que filtra `postgres_changes` pelas policies de
 * SELECT da linha).
 */
const ORG = "dddddddd-0000-4000-8000-000000000001";
const OUTRA = "dddddddd-0000-4000-8000-000000000002";
const u = (n: number) => `dddddddd-1111-4000-8000-00000000000${n}`;
const ADMIN = u(1), GERENTE = u(2), ANA = u(3), BIA = u(4), CAIO = u(5), LEITOR = u(6), ESTRANHO = u(7);
const CX = "dddddddd-2222-4000-8000-000000000001";
const CY = "dddddddd-2222-4000-8000-000000000002";
const CZ = "dddddddd-2222-4000-8000-000000000003";
const CO = "dddddddd-2222-4000-8000-000000000009";
const P1 = "dddddddd-5555-4000-8000-000000000001";
const P2 = "dddddddd-5555-4000-8000-000000000002";
const VENDAS = "dddddddd-7777-4000-8000-000000000001";
const DEP_OUTRA = "dddddddd-7777-4000-8000-000000000002";
const k = (n: number) => `dddddddd-3333-4000-8000-00000000000${n}`;
const c = (n: number) => `dddddddd-4444-4000-8000-00000000000${n}`;
const l = (n: number) => `dddddddd-6666-4000-8000-00000000000${n}`;

const conversas = "select count(*) from public.conversations where organization_id = '" + ORG + "';";
const negocios = "select count(*) from public.crm_leads where organization_id = '" + ORG + "';";

function departamento(perm: object) {
  sql(`update public.departments set permissions = '${JSON.stringify(perm)}' where id = '${VENDAS}';`);
}
function ajuste(user: string, perm: object | null) {
  sql(`update public.user_organizations set permission_overrides = ${perm ? `'${JSON.stringify(perm)}'` : "null"}
        where user_id = '${user}' and organization_id = '${ORG}';`);
}
function noDepartamento(user: string, dep: string | null) {
  sql(`update public.user_organizations set department_id = ${dep ? `'${dep}'` : "null"}
        where user_id = '${user}' and organization_id = '${ORG}';`);
}

beforeAll(() => {
  const membros: Array<[string, string]> = [[ADMIN, "admin"], [GERENTE, "manager"], [ANA, "agent"], [BIA, "agent"], [CAIO, "agent"], [LEITOR, "viewer"]];
  sql(`
    insert into auth.users (id, email) select x, x || '@invariant.test' from unnest(array[${[...membros.map(([i]) => i), ESTRANHO].map((i) => `'${i}'::uuid`).join(",")}]) x on conflict do nothing;
    insert into public.organizations (id, slug, legal_name, display_name) values
      ('${ORG}', 'perm-inv', 'Perm Inv', 'Perm Inv'), ('${OUTRA}', 'perm-outra', 'Perm Outra', 'Perm Outra') on conflict do nothing;
    ${membros.map(([i, r]) => `insert into public.user_organizations (user_id, organization_id, role, accepted_at) values ('${i}', '${ORG}', '${r}', now());`).join("\n")}
    insert into public.user_organizations (user_id, organization_id, role, accepted_at) values ('${ESTRANHO}', '${OUTRA}', 'admin', now());
    insert into public.channel_sessions (id, organization_id, waha_session_name, webhook_secret_encrypted) values
      ('${CX}', '${ORG}', 'perm-x', '\\x00'), ('${CY}', '${ORG}', 'perm-y', '\\x00'), ('${CZ}', '${ORG}', 'perm-z', '\\x00'),
      ('${CO}', '${OUTRA}', 'perm-o', '\\x00');
    insert into public.contacts (id, organization_id, display_name) values
      ('${k(1)}', '${ORG}', 'X livre'), ('${k(2)}', '${ORG}', 'Y livre'), ('${k(3)}', '${ORG}', 'X da Bia'),
      ('${k(4)}', '${ORG}', 'X do Caio'), ('${k(5)}', '${ORG}', 'Sem conversa'), ('${k(9)}', '${OUTRA}', 'Outra');
    insert into public.conversations (id, organization_id, contact_id, channel_session_id, status, assigned_to_user_id) values
      ('${c(1)}', '${ORG}', '${k(1)}', '${CX}', 'open', null), ('${c(2)}', '${ORG}', '${k(2)}', '${CY}', 'open', null),
      ('${c(3)}', '${ORG}', '${k(3)}', '${CX}', 'claimed', '${BIA}'), ('${c(4)}', '${ORG}', '${k(4)}', '${CX}', 'claimed', '${CAIO}'),
      ('${c(9)}', '${OUTRA}', '${k(9)}', '${CO}', 'open', null);
    insert into public.messages (organization_id, conversation_id, contact_id, channel_session_id, type, direction, body, status)
      select organization_id, id, contact_id, channel_session_id, 'text', 'inbound', 'oi', 'received' from public.conversations where id in ('${c(1)}', '${c(2)}');
    insert into public.crm_pipelines (id, organization_id, name, slug) values
      ('${P1}', '${ORG}', 'Vendas', 'vendas'), ('${P2}', '${ORG}', 'Pós', 'pos');
    insert into public.crm_stages (id, organization_id, pipeline_id, name, slug, position) values
      ('${P1}'::uuid, '${ORG}', '${P1}', 'Novo', 'novo', 1) on conflict do nothing;
    insert into public.crm_stages (organization_id, pipeline_id, name, slug, position) values ('${ORG}', '${P2}', 'Novo', 'novo', 1);
    insert into public.crm_leads (id, organization_id, pipeline_id, stage_id, title, owner_user_id) values
      ('${l(1)}', '${ORG}', '${P1}', '${P1}', 'P1 livre', null),
      ('${l(2)}', '${ORG}', '${P2}', (select id from public.crm_stages where pipeline_id = '${P2}'), 'P2 livre', null),
      ('${l(3)}', '${ORG}', '${P1}', '${P1}', 'P1 do Caio', '${CAIO}');
    insert into public.departments (id, organization_id, name) values ('${VENDAS}', '${ORG}', 'Vendas'), ('${DEP_OUTRA}', '${OUTRA}', 'Outra');
  `);
});

describe("sem departamento nem ajuste, nada muda", () => {
  it("cada papel vê o que via antes (visibility_mode padrão = próprios + sem dono)", () => {
    expect(countAs(ADMIN, conversas)).toBe(4);
    expect(countAs(GERENTE, conversas)).toBe(4);
    expect(countAs(LEITOR, conversas)).toBe(4);
    expect(countAs(ANA, conversas)).toBe(2);
    expect(countAs(CAIO, conversas)).toBe(3);
    expect(countAs(ANA, negocios)).toBe(2);
    expect(countAs(ANA, "select count(*) from public.channel_sessions where organization_id = '" + ORG + "';")).toBe(3);
  });

  it("fn_permissao_efetiva diz recorte = false", () => {
    expect(sql(`select public.fn_permissao_efetiva('${ORG}', '${ANA}')->>'recorte';`)).toBe("false");
  });
});

describe("departamento", () => {
  it("canal X + nível departamento: vê X dos colegas, nada de Y, mesmo com visibility_mode padrão", () => {
    departamento({ recursos: { conversas: { visibilidade: "departamento" } }, canais: [CX] });
    noDepartamento(ANA, VENDAS);
    noDepartamento(BIA, VENDAS);
    // c1 (X livre) + c3 (X da Bia, colega). Fora: c2 (Y), c4 (X do Caio, de outro departamento).
    expect(countAs(ANA, conversas)).toBe(2);
    expect(countAs(ANA, `select count(*) from public.conversations where id = '${c(2)}';`)).toBe(0);
    expect(countAs(ANA, `select count(*) from public.messages where conversation_id = '${c(2)}';`)).toBe(0);
    expect(countAs(ANA, `select count(*) from public.channel_sessions where organization_id = '${ORG}';`)).toBe(1);
    expect(countAs(ANA, `select count(*) from public.contacts where id = '${k(2)}';`)).toBe(0);
    expect(countAs(ANA, `select count(*) from public.contacts where id = '${k(5)}';`)).toBe(1);
  });

  it("não escreve mensagem nem move conversa do canal Y", () => {
    expect(
      writeCountAs(ANA, `insert into public.messages (organization_id, conversation_id, contact_id, channel_session_id, type, direction, body, status)
        values ('${ORG}', '${c(2)}', '${k(2)}', '${CY}', 'text', 'outbound', 'x', 'queued')`),
    ).toBe(0);
    expect(writeCountAs(ANA, `update public.conversations set status = 'closed' where id = '${c(2)}'`)).toBe(0);
    expect(sql(`set role authenticated; select set_config('request.jwt.claims', '{"sub":"${ANA}"}', false);
      select count(*) from public.fn_conversation_assign('${ORG}', '${c(2)}', '${ANA}', 'manual');`).split("\n").pop()).toBe("0");
  });

  it("ninguém recebe conversa de canal que não vê (roteador e atribuição)", () => {
    expect(sql(`select public.fn_usuario_atende_canal('${ORG}', '${ANA}', '${CY}');`)).toBe("f");
    expect(sql(`select public.fn_usuario_atende_canal('${ORG}', '${CAIO}', '${CY}');`)).toBe("t");
    expect(() => sql(`select * from public.fn_conversation_assign('${ORG}', '${c(2)}', '${ANA}', 'manual');`)).toThrow(/assignee_not_eligible_member/);
    expect(sql(`select public.fn_channel_routing_claim('${ORG}', '${c(2)}', '${CY}', '${ANA}');`)).toBe("candidate_not_allowed");
  });

  it("ajuste individual vence o departamento, e editar o departamento não o apaga", () => {
    ajuste(ANA, { canais: [] });
    expect(countAs(ANA, conversas)).toBe(3); // + c2 (Y)
    departamento({ recursos: { conversas: { visibilidade: "todos" } }, canais: [CX] });
    expect(countAs(ANA, conversas)).toBe(4); // nível do departamento novo, canais do ajuste
    expect(countAs(BIA, conversas)).toBe(3); // Bia herda só X
    ajuste(ANA, null);
    expect(countAs(ANA, conversas)).toBe(3);
  });

  it("apagar o único canal da lista não libera os outros", () => {
    departamento({ recursos: { conversas: { visibilidade: "todos" } }, canais: [CZ] });
    sql(`delete from public.channel_sessions where id = '${CZ}';`);
    expect(countAs(ANA, conversas)).toBe(0);
  });

  it("funis limitam negócios", () => {
    departamento({ recursos: { negocios: { visibilidade: "todos" } }, funis: [P1] });
    expect(countAs(ANA, negocios)).toBe(2); // l1, l3
    expect(countAs(ANA, `select count(*) from public.crm_pipelines where organization_id = '${ORG}';`)).toBe(1);
  });

  it("mesclar contatos: erro de entrada continua o mesmo para quem não tem recorte", () => {
    // A guarda do recorte vem DEPOIS da validação: a rota de mescla mapeia cada erro para um HTTP diferente.
    expect(() =>
      sql(`set role authenticated; select set_config('request.jwt.claims', '{"sub":"${ADMIN}"}', false);
           select public.fn_mesclar_contatos('${ORG}', '${k(1)}', array['dddddddd-3333-4000-8000-0000000000ff']::uuid[]);`),
    ).toThrow(/contato_secundario_indisponivel/);
  });

  it("administrador ignora departamento e ajuste", () => {
    noDepartamento(ADMIN, VENDAS);
    ajuste(ADMIN, { recursos: { conversas: { visibilidade: "nenhum" } } });
    expect(countAs(ADMIN, conversas)).toBe(4);
    ajuste(ADMIN, null);
    noDepartamento(ADMIN, null);
  });
});

describe("o papel é o teto", () => {
  it("leitor com 'todos' e 'excluir' não exclui", () => {
    departamento({ recursos: { conversas: { visibilidade: "todos", excluir: true }, contatos: { excluir: true } } });
    noDepartamento(LEITOR, VENDAS);
    expect(countAs(LEITOR, conversas)).toBe(4);
    expect(writeCountAs(LEITOR, `delete from public.contacts where id = '${k(5)}'`)).toBe(0);
    expect(sql(`select public.fn_permissao_efetiva('${ORG}', '${LEITOR}') #>> '{recursos,contatos,excluir}';`)).toBe("false");
  });

  it("excluir desligado barra a exclusão de quem o papel deixaria", () => {
    ajuste(CAIO, { recursos: { contatos: { excluir: false } } });
    expect(writeCountAs(CAIO, `delete from public.contacts where id = '${k(5)}'`)).toBe(0);
    ajuste(CAIO, null);
  });
});

describe("isolamento entre organizações", () => {
  it("não vê departamento nem conversa da outra, e não aponta para departamento de outra", () => {
    expect(countAs(ANA, `select count(*) from public.departments where organization_id = '${ORG}';`)).toBeGreaterThan(0); // controle
    expect(countAs(ANA, `select count(*) from public.departments where organization_id = '${OUTRA}';`)).toBe(0);
    expect(countAs(ESTRANHO, `select count(*) from public.departments where organization_id = '${ORG}';`)).toBe(0);
    expect(countAs(ANA, `select count(*) from public.conversations where organization_id = '${OUTRA}';`)).toBe(0);
    expect(() => noDepartamento(ANA, DEP_OUTRA)).toThrow(/user_organizations_department_fk/);
  });

  it("só o administrador da organização escreve departamento", () => {
    expect(writeCountAs(GERENTE, `insert into public.departments (organization_id, name) values ('${ORG}', 'X')`)).toBe(0);
    expect(writeCountAs(ESTRANHO, `update public.departments set name = 'Y' where id = '${VENDAS}'`)).toBe(0);
    expect(writeCountAs(ADMIN, `update public.departments set name = 'Vendas' where id = '${VENDAS}'`)).toBe(1);
  });

  it("departamento com gente não some", () => {
    expect(() => sql(`delete from public.departments where id = '${VENDAS}';`)).toThrow(/user_organizations_department_fk/);
  });

  it("formato inválido é recusado pelo banco", () => {
    expect(() => departamento({ recursos: { agentes: { visibilidade: "meus" } } })).toThrow(/departments_permissions_check/);
    expect(() => departamento({ canais: ["nao-e-uuid"] })).toThrow(/departments_permissions_check/);
  });
});

describe("o que a revisão de segurança fechou", () => {
  it("event_log (payload com trecho de mensagem) fecha para quem tem recorte", () => {
    sql(`insert into public.event_log (organization_id, event_type, entity_kind, payload)
         values ('${ORG}', 'message.received', 'message', '{"body_preview":"segredo"}');`);
    const eventos = `select count(*) from public.event_log where organization_id = '${ORG}';`;
    departamento({ canais: [CX] });
    noDepartamento(ANA, VENDAS);
    expect(countAs(CAIO, eventos)).toBeGreaterThan(0); // controle: sem recorte, como antes
    expect(countAs(ANA, eventos)).toBe(0);
    noDepartamento(ANA, null);
  });

  it("exporte LGPD só para administrador", () => {
    // No Supabase, `authenticated` lê storage.objects com RLS ligada; o Postgres dos testes não traz nenhum dos dois.
    sql(`grant select on storage.objects to authenticated; alter table storage.objects enable row level security;
         insert into storage.objects (bucket_id, name) values ('lgpd-exports', '${ORG}/titular.json');`);
    const exporte = `select count(*) from storage.objects where bucket_id = 'lgpd-exports' and name = '${ORG}/titular.json';`;
    expect(countAs(ADMIN, exporte)).toBe(1);
    expect(countAs(GERENTE, exporte)).toBe(0);
    expect(countAs(ESTRANHO, exporte)).toBe(0);
  });

  it("colega que saiu da organização não abre os negócios dele para o departamento", () => {
    // (Conversa não serve de prova: a saída já as desatribui, trg_routing_member_revoked. Negócio fica com o dono.)
    departamento({ recursos: { negocios: { visibilidade: "departamento" } } });
    noDepartamento(ANA, VENDAS);
    noDepartamento(CAIO, VENDAS);
    const doCaio = `select count(*) from public.crm_leads where id = '${l(3)}';`;
    expect(countAs(ANA, doCaio)).toBe(1);
    sql(`update public.user_organizations set revoked_at = now() where user_id = '${CAIO}' and organization_id = '${ORG}';`);
    expect(countAs(ANA, doCaio)).toBe(0);
    // A saída também tira a pessoa do departamento: a volta não traz o acesso antigo.
    expect(sql(`select coalesce(department_id::text, 'nenhum') from public.user_organizations where user_id = '${CAIO}' and organization_id = '${ORG}';`)).toBe("nenhum");
    sql(`update public.user_organizations set revoked_at = null where user_id = '${CAIO}' and organization_id = '${ORG}';`);
    noDepartamento(ANA, null);
  });

  it("decrypt_cpf não diz a quem não pode ler se o contato tem CPF", () => {
    // Antes, contato sem CPF devolvia null para qualquer um; agora a autorização vem primeiro.
    expect(() =>
      sql(`set role authenticated; select set_config('request.jwt.claims', '{"sub":"${ESTRANHO}"}', false);
           select public.decrypt_cpf('${k(5)}');`),
    ).toThrow(/forbidden_org/);
  });
});

describe("paridade: a regra em TypeScript e em SQL", () => {
  const D = { recursos: { conversas: { visibilidade: "departamento" as const, exportar: false }, contatos: { excluir: false } }, canais: [CX] };
  const A = { recursos: { conversas: { visibilidade: "todos" as const } }, funis: [P1] };
  const casos: EntradaDaPermissao[] = [];
  for (const papel of ["viewer", "agent", "manager", "admin"] as const)
    for (const departamento of [null, D, {}])
      for (const ajuste of [null, A, { canais: [] }])
        for (const modo of [null, "all", "own_and_unassigned", "own"]) casos.push({ papel, departamento, ajuste, modo });

  it(`${casos.length} casos dão o mesmo resultado`, () => {
    const q = (x: object | null) => (x === null ? "null" : `'${JSON.stringify(x)}'::jsonb`);
    const linhas = sql(
      casos.map((e) => `select public.fn_permissao_calcular('${e.papel}', ${q(e.departamento)}, ${q(e.ajuste)}, ${e.modo ? `'${e.modo}'` : "null"});`).join("\n"),
    ).split("\n");
    casos.forEach((e, i) => expect(JSON.parse(linhas[i]!), JSON.stringify(e)).toEqual(calcularPermissao(e)));
  });
});

// As policies de conversations, crm_leads e contacts escrevem a regra de dono por extenso (migration 0752: com
// `set search_path`, fn_alcanca_dono não é embutida e custava uma chamada por linha). Este caso prende as duas
// formas uma à outra, nível a nível.
describe("paridade: policies x fn_alcanca_dono", () => {
  const NIVEIS = ["nenhum", "somente_meus", "meus", "departamento", "todos"] as const;
  const COLEGAS = `array['${ANA}', '${BIA}']::uuid[]`;
  const casos: Array<[string, string, string]> = [
    ["conversas", "conversations", "assigned_to_user_id"],
    ["negocios", "crm_leads", "owner_user_id"],
    ["contatos", "contacts", "carteira_user_id"],
  ];

  beforeAll(() => {
    sql(`update public.contacts set carteira_user_id = case id when '${k(1)}' then '${ANA}'::uuid when '${k(3)}' then '${BIA}'::uuid
                                                          when '${k(4)}' then '${CAIO}'::uuid end
            , carteira_origem = case when id in ('${k(1)}', '${k(3)}', '${k(4)}') then 'manual' end
            , carteira_definida_em = case when id in ('${k(1)}', '${k(3)}', '${k(4)}') then now() end
          where organization_id = '${ORG}';
         insert into public.crm_leads (organization_id, pipeline_id, stage_id, title, owner_user_id)
           values ('${ORG}', '${P1}', '${P1}', 'P1 da Ana', '${ANA}'), ('${ORG}', '${P1}', '${P1}', 'P1 da Bia', '${BIA}');
         insert into public.conversations (organization_id, contact_id, channel_session_id, status, assigned_to_user_id)
           values ('${ORG}', '${k(5)}', '${CX}', 'claimed', '${ANA}');`);
    ajuste(ANA, null);
    noDepartamento(ANA, VENDAS);
    noDepartamento(BIA, VENDAS);
  });

  for (const [recurso, tabela, dono] of casos)
    for (const nivel of NIVEIS.filter((n) => n !== "somente_meus" || recurso !== "contatos")) // contatos não chega a somente_meus
      it(`${recurso} = ${nivel}`, () => {
        // Contatos isolados da carteira: conversas e negócios fechados, para nenhum contato entrar por item.
        const fecha = recurso === "contatos" ? { conversas: { visibilidade: "nenhum" }, negocios: { visibilidade: "nenhum" } } : {};
        // `somente_meus` não se escolhe no departamento: vem de "O que cada atendente enxerga" = só os meus.
        const settings = nivel === "somente_meus" ? `coalesce(settings, '{}') || '{"visibility_mode":"own"}'` : "settings - 'visibility_mode'";
        sql(`update public.organizations set settings = ${settings} where id = '${ORG}';`);
        departamento({ recursos: { ...fecha, ...(nivel === "somente_meus" ? {} : { [recurso]: { visibilidade: nivel } }) } });
        const regra = `public.fn_alcanca_dono('${nivel}', ${dono}, '${ANA}', ${COLEGAS})`;
        const esperado = Number(sql(`select count(*) from public.${tabela} where organization_id = '${ORG}' and ${regra};`).trim().split("\n").pop());
        expect(countAs(ANA, `select count(*) from public.${tabela} where organization_id = '${ORG}';`)).toBe(esperado);
        expect(countAs(ANA, `select count(*) from public.${tabela} where organization_id = '${ORG}' and not ${regra};`)).toBe(0);
      });
});
