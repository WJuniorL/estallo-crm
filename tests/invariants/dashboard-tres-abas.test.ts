import { beforeAll, describe, expect, it } from "vitest";

import { lastLine, sql } from "./gov-helpers";

/**
 * Dashboard em três abas (migration 0746) contra o Postgres REAL do baseline:
 * o registro de atendimentos feito pelos gatilhos e as contas das três abas.
 *
 * Namespace d0746… (exclusivo deste arquivo). Sem PII.
 */

const id = (grupo: number, n: number) =>
  `d0746000-${String(grupo).repeat(4)}-4000-8000-${String(n).padStart(12, "0")}`;
const ORG = id(0, 1);
const ORG_2 = id(0, 2);
const GESTOR = id(1, 1);
const ATENDENTE_A = id(1, 2);
const ATENDENTE_B = id(1, 3);
const GESTOR_2 = id(1, 4);
const FUNIL = id(2, 1);
const FUNIL_2 = id(2, 2);
const FUNIL_ORG2 = id(2, 3);
const SESSAO = id(5, 1);
const SESSAO_2 = id(5, 2);
const AGENTE = id(6, 1);

const JULHO =
  "'2026-07-01T00:00:00-03', '2026-08-01T00:00:00-03', '2026-06-01T00:00:00-03', '2026-07-01T00:00:00-03'";
const HOJE =
  "now() - interval '1 day', now() + interval '1 day', now() - interval '3 days', now() - interval '1 day'";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

function como(usuario: string, expressao: string): Json {
  return JSON.parse(
    lastLine(
      sql(`
        set role authenticated;
        do $c$ begin perform set_config('request.jwt.claims', '{"sub":"${usuario}"}', false); end $c$;
        select ${expressao}::text;
      `),
    ),
  );
}
const servidor = (expressao: string): Json =>
  JSON.parse(lastLine(sql(`set role service_role; select ${expressao}::text;`)));

const visao = (usuario: string, org = ORG, extra = "") =>
  como(usuario, `public.fn_dashboard_visao_geral('${org}', ${JULHO}${extra})`);
const atendimento = (usuario: string, org = ORG, extra = "") =>
  como(usuario, `public.fn_dashboard_atendimento('${org}', ${HOJE}${extra})`);
const conversas = (usuario: string, tipo: string, extra = "") =>
  como(
    usuario,
    `public.fn_dashboard_conversas('${ORG}', '${tipo}', now() - interval '1 day', now() + interval '1 day'${extra})`,
  );
const ia = (org = ORG) => servidor(`public.fn_dashboard_ia('${org}', ${HOJE})`);

const episodios = (conversa: string): Json[] =>
  JSON.parse(
    lastLine(
      sql(`select coalesce(jsonb_agg(to_jsonb(e) order by e.registrado_em, e.iniciado_em), '[]')::text
             from public.atendimento_episodios e where e.conversation_id = '${conversa}';`),
    ),
  );

const abrir = (n: number, org = ORG, sessao = SESSAO, dono: string | null = null) =>
  sql(`
    insert into public.contacts (id, organization_id, display_name) values ('${id(3, n)}', '${org}', 'Contato ${n}');
    insert into public.conversations (id, organization_id, contact_id, channel_session_id, status, assigned_to_user_id)
      values ('${id(4, n)}', '${org}', '${id(3, n)}', '${sessao}', 'open', ${dono ? `'${dono}'` : "null"});
  `);
const clienteEscreve = (n: number) =>
  sql(
    `update public.conversations set last_inbound_at = clock_timestamp() where id = '${id(4, n)}';`,
  );
const envio = (
  n: number,
  via: string,
  status = "sent",
  org = ORG,
  sessao = SESSAO,
  quem = "null",
) =>
  sql(`insert into public.messages
         (organization_id, conversation_id, contact_id, channel_session_id, type, direction, status, sent_via, sent_by_user_id, sent_at, body)
       values ('${org}', '${id(4, n)}', '${id(3, n)}', '${sessao}', 'text', 'outbound', '${status}', '${via}', ${quem}, clock_timestamp(), 'x');`);
const passagem = (n: number) =>
  sql(`
    insert into public.passagens_de_atendimento
      (organization_id, contact_id, conversation_id, motor, origem, motivo_codigo, body)
      select '${ORG}', '${id(3, n)}', '${id(4, n)}', 'engine', 'pedido_explicito', 'requested_human', 'x';
    update public.conversations set bot_silenced_until = 'infinity', last_handoff_at = now() where id = '${id(4, n)}';
  `);

beforeAll(() => {
  sql(`
    insert into auth.users (id, email) values
      ('${GESTOR}', 'd0746-gestor@invariant.test'), ('${ATENDENTE_A}', 'd0746-a@invariant.test'),
      ('${ATENDENTE_B}', 'd0746-b@invariant.test'), ('${GESTOR_2}', 'd0746-gestor-2@invariant.test');
    insert into public.organizations (id, slug, legal_name, display_name, settings) values
      ('${ORG}', 'd0746-a', 'D0746 A', 'D0746 A', jsonb_build_object('visibility_mode', 'own')),
      ('${ORG_2}', 'd0746-b', 'D0746 B', 'D0746 B', '{}'::jsonb);
    insert into public.user_organizations (user_id, organization_id, role, accepted_at) values
      ('${GESTOR}', '${ORG}', 'manager', now()), ('${ATENDENTE_A}', '${ORG}', 'agent', now()),
      ('${ATENDENTE_B}', '${ORG}', 'agent', now()), ('${GESTOR_2}', '${ORG_2}', 'manager', now());
    insert into public.channel_sessions (id, organization_id, waha_session_name, webhook_secret_encrypted) values
      ('${SESSAO}', '${ORG}', 'd0746-a', '\\x00'::bytea), ('${SESSAO_2}', '${ORG_2}', 'd0746-b', '\\x00'::bytea);
    insert into public.ai_agents (id, organization_id, name, system_prompt) values ('${AGENTE}', '${ORG}', 'Sofia', 'x');

    insert into public.crm_pipelines (id, organization_id, name, slug) values
      ('${FUNIL}', '${ORG}', 'D0746 Comercial', 'd0746-1'), ('${FUNIL_2}', '${ORG}', 'D0746 Parcerias', 'd0746-2'),
      ('${FUNIL_ORG2}', '${ORG_2}', 'D0746 Outro', 'd0746-3');
    insert into public.crm_stages (id, organization_id, pipeline_id, name, slug, position, is_won, is_lost) values
      ('${id(7, 1)}', '${ORG}', '${FUNIL}', 'Qualificação', 'qualificacao', 1000, false, false),
      ('${id(7, 2)}', '${ORG}', '${FUNIL}', 'Proposta', 'proposta', 2000, false, false),
      ('${id(7, 3)}', '${ORG}', '${FUNIL}', 'Ganho', 'ganho', 3000, true, false),
      ('${id(7, 4)}', '${ORG}', '${FUNIL}', 'Perdido', 'perdido', 4000, false, true),
      ('${id(7, 5)}', '${ORG}', '${FUNIL_2}', 'Qualificação', 'qualificacao', 1000, false, false),
      ('${id(7, 6)}', '${ORG_2}', '${FUNIL_ORG2}', 'Ganho', 'ganho', 1000, true, false);

    set session_replication_role = replica;
    insert into public.crm_leads
      (id, organization_id, pipeline_id, stage_id, title, status, value_cents, currency, owner_kind, owner_user_id,
       source, created_at, closed_at, stage_changed_at, lost_reason) values
      -- Ganhos de julho: ciclos de 10 e 20 dias. O L1 fecha às 23h de 14/07 em São Paulo (15/07 em UTC).
      ('${id(8, 1)}', '${ORG}', '${FUNIL}', '${id(7, 3)}', 'L1', 'won', 10000, 'BRL', 'user', '${ATENDENTE_A}', 'Site', '2026-07-05T02:00Z', '2026-07-15T02:00Z', null, null),
      ('${id(8, 2)}', '${ORG}', '${FUNIL}', '${id(7, 3)}', 'L2', 'won', 30000, 'BRL', 'user', '${ATENDENTE_B}', '', '2026-07-06T12:00Z', '2026-07-26T12:00Z', null, null),
      ('${id(8, 3)}', '${ORG}', '${FUNIL}', '${id(7, 4)}', 'L3', 'lost', 5000, 'BRL', 'user', '${ATENDENTE_A}', 'Site', '2026-07-07T12:00Z', '2026-07-20T12:00Z', null, 'Preço'),
      ('${id(8, 4)}', '${ORG}', '${FUNIL}', '${id(7, 2)}', 'L4', 'open', 7000, 'BRL', 'user', '${ATENDENTE_A}', 'Site', '2026-07-08T12:00Z', null, '2026-07-09T12:00Z', null),
      ('${id(8, 5)}', '${ORG}', '${FUNIL_2}', '${id(7, 5)}', 'L5', 'open', 2000, 'BRL', null, null, 'Indicação', '2026-07-09T00:00Z', null, now(), null),
      ('${id(8, 6)}', '${ORG}', '${FUNIL}', '${id(7, 3)}', 'L6', 'won', 40000, 'BRL', 'user', '${ATENDENTE_A}', 'Site', '2026-06-10T12:00Z', '2026-06-20T12:00Z', null, null),
      ('${id(8, 7)}', '${ORG}', '${FUNIL}', '${id(7, 4)}', 'L7', 'lost', 99900, 'BRL', 'user', '${ATENDENTE_A}', 'Site', '2026-07-10T12:00Z', '2026-07-11T12:00Z', null, 'moved_to_another_pipeline'),
      ('${id(8, 8)}', '${ORG}', '${FUNIL}', '${id(7, 1)}', 'L8', 'open', 9900, 'USD', 'user', '${ATENDENTE_B}', 'Site', '2026-07-11T12:00Z', null, now(), null),
      ('${id(8, 9)}', '${ORG_2}', '${FUNIL_ORG2}', '${id(7, 6)}', 'L9', 'won', 12300, 'BRL', 'user', '${GESTOR_2}', 'Site', '2026-07-05T12:00Z', '2026-07-15T12:00Z', null, null);
    set session_replication_role = origin;
  `);
});

describe("Visão geral", () => {
  it("todos os funis: ganhos, perdas, ciclo e comparação; transferência entre funis não é perda", () => {
    const d = visao(GESTOR);
    expect(d.atual).toEqual({
      criados: 6,
      ganhos: 2,
      perdidos: 1,
      valor_ganho: 40000,
      valor_perdido: 5000,
      ciclo_minutos: 21600,
    });
    expect(d.anterior).toMatchObject({ ganhos: 1, valor_ganho: 40000 });
    expect(d.perdas).toEqual([{ motivo: "Preço", quantidade: 1 }]);
  });

  it("o dia é o do fuso da organização", () => {
    const dias = visao(GESTOR)
      .serie.filter((s: Json) => s.janela === "atual")
      .map((s: Json) => [s.dia, s.valor]);
    expect(dias).toEqual([
      ["2026-07-14", 10000],
      ["2026-07-26", 30000],
    ]);
  });

  it("carteira: etapa de mesmo nome soma, vazia só com funil escolhido, outra moeda conta sem somar valor", () => {
    const d = visao(GESTOR);
    expect(d.carteira).toEqual({
      quantidade: 3,
      valor: 9000,
      sem_dono: 1,
      parados: 1,
      etapas: [
        { nome: "Qualificação", quantidade: 2 },
        { nome: "Proposta", quantidade: 1 },
      ],
    });
    expect(
      visao(
        GESTOR,
        ORG,
        `, p_pipeline => '${FUNIL_2}', p_sem_dono => false, p_owner => '${GESTOR}'`,
      ).carteira.etapas,
    ).toEqual([{ nome: "Qualificação", quantidade: 0 }]);
    expect(d.moedas).toEqual(["BRL", "USD"]);
    expect(visao(GESTOR, ORG, ", p_moeda => 'USD'").carteira.valor).toBe(9900);
  });

  it("origens: a não informada é uma linha, e os filtros recortam", () => {
    const origens = visao(GESTOR).origens as Json[];
    expect(origens.map((o) => [o.origem, o.criados, o.ganhos, o.fechados, o.valor])).toEqual([
      ["", 1, 1, 1, 30000],
      ["Site", 4, 1, 2, 10000],
      ["Indicação", 1, 0, 0, 0],
    ]);
    expect(visao(GESTOR, ORG, ", p_source => ''").atual.ganhos).toBe(1);
    expect(visao(GESTOR, ORG, `, p_pipeline => '${FUNIL_2}'`).carteira.quantidade).toBe(1);
    expect(visao(GESTOR, ORG, `, p_owner => '${ATENDENTE_B}'`).atual.valor_ganho).toBe(30000);
    expect(visao(GESTOR, ORG, ", p_sem_dono => true").carteira.quantidade).toBe(1);
  });

  it("a lista por trás do número tem o mesmo total do número", () => {
    const lista = (tipo: string, chave = "null") =>
      como(
        GESTOR,
        `public.fn_dashboard_oportunidades('${ORG}', '${tipo}', '2026-07-01T00:00:00-03', '2026-08-01T00:00:00-03', ${chave})`,
      );
    expect(lista("ganhos").linhas.map((l: Json) => l.nome)).toEqual(["L2", "L1"]);
    expect(lista("criados").total).toBe(6);
    expect(lista("fechados").total).toBe(3);
    expect(lista("perda", "'Preço'").linhas[0].nome).toBe("L3");
    expect(lista("etapa", "'Qualificação'").total).toBe(2);
    expect(lista("parados").linhas[0].nome).toBe("L4");
    expect(lista("sem_dono").linhas[0].nome).toBe("L5");
    expect(lista("inventado").total).toBe(0);
  });

  it("atendente no modo 'só os seus' e organização forjada: a RLS escopa", () => {
    expect(visao(ATENDENTE_A).atual).toMatchObject({ ganhos: 1, valor_ganho: 10000 });
    expect(visao(GESTOR_2).atual.criados).toBe(0);
    expect(visao(GESTOR_2).opcoes_de_origem).toEqual([]);
    expect(visao(GESTOR_2, ORG_2).atual.ganhos).toBe(1);
  });
});

describe("registro de atendimentos", () => {
  it("IA → transferência → fila → resposta → encerramento → reabertura, sem contar em dobro", () => {
    abrir(1);
    const conversa = id(4, 1);
    clienteEscreve(1);
    sql(`insert into public.llm_calls (organization_id, contact_id, agent_id, purpose, provider, model, coins)
         values ('${ORG}', '${id(3, 1)}', '${AGENTE}', 'agent_turn', 'openai', 'x', 12),
                ('${ORG}', '${id(3, 1)}', null, 'assistente_otis', 'openai', 'x', 99);`);
    envio(1, "ai", "queued");
    expect(episodios(conversa)[0].primeira_ia_em).toBeNull();
    sql(`update public.messages set status = 'sent' where conversation_id = '${conversa}';
         update public.messages set status = 'delivered' where conversation_id = '${conversa}';`);
    let [ep] = episodios(conversa);
    expect(ep.primeira_ia_em).not.toBeNull();
    expect(ep.ai_agent_id).toBe(AGENTE);
    expect(ep.entrou_na_fila_em).toBeNull();

    passagem(1);
    [ep] = episodios(conversa);
    expect(ep.transferida_em).not.toBeNull();
    expect(atendimento(GESTOR).fila).toMatchObject({ total: 1, faixas: [1, 0, 0, 0] });
    expect(atendimento(GESTOR).ativas).toBe(0);

    sql(
      `update public.conversations set assigned_to_user_id = '${ATENDENTE_A}' where id = '${conversa}';`,
    );
    envio(1, "user", "sent", ORG, SESSAO, `'${ATENDENTE_A}'`);
    const d = atendimento(GESTOR);
    expect(d.fila.total).toBe(0);
    expect(d.ativas).toBe(1);
    expect(d.atual).toMatchObject({ entradas: 1, respondidas: 1, encerradas: 0 });
    expect(d.atual.resposta_min).toBeGreaterThan(0);

    sql(`update public.conversations set status = 'closed' where id = '${conversa}';`);
    expect(atendimento(GESTOR).atual).toMatchObject({ entradas: 1, encerradas: 1 });
    expect(atendimento(GESTOR).ativas).toBe(0);

    sql(
      `update public.conversations set status = 'open', bot_silenced_until = null, assigned_to_user_id = null where id = '${conversa}';`,
    );
    clienteEscreve(1);
    const eps = episodios(conversa);
    expect(eps).toHaveLength(2);
    expect(eps[0].encerrada_em).not.toBeNull();
    expect(eps[1]).toMatchObject({
      encerrada_em: null,
      primeira_ia_em: null,
      entrou_na_fila_em: null,
    });

    const r = ia();
    expect(r.atual).toEqual({
      conversas: 1,
      encerradas: 1,
      sem_humano: 0,
      transferidas: 1,
      creditos: 12,
    });
    expect(r.agentes).toEqual([
      expect.objectContaining({
        nome: "Sofia",
        conversas: 1,
        encerradas: 1,
        sem_humano: 0,
        transferidas: 1,
        creditos: 12,
      }),
    ]);
  });

  it("transferida de novo depois de respondida: volta à fila e a espera recomeça", () => {
    abrir(2);
    clienteEscreve(2);
    envio(2, "ai");
    passagem(2);
    envio(2, "external_device");
    expect(conversas(GESTOR, "ativas").linhas.map((l: Json) => l.conversation_id)).toContain(
      id(4, 2),
    );
    const antes = episodios(id(4, 2))[0];
    passagem(2);
    const depois = episodios(id(4, 2))[0];
    expect(depois.respondida_em).toBeNull();
    expect(depois.entrou_na_fila_em).toBe(antes.entrou_na_fila_em);
    expect(depois.primeira_resposta_humana_em).toBe(antes.primeira_resposta_humana_em);
    expect(depois.na_fila_desde > antes.na_fila_desde).toBe(true);
    expect(conversas(GESTOR, "fila").linhas.map((l: Json) => l.conversation_id)).toContain(
      id(4, 2),
    );
  });

  it("assumida sem IA: a espera conta da mensagem do cliente", () => {
    abrir(3);
    clienteEscreve(3);
    envio(3, "user", "sent", ORG, SESSAO, `'${ATENDENTE_A}'`);
    const [ep] = episodios(id(4, 3));
    expect(ep.entrou_na_fila_em).toBe(ep.cliente_escreveu_em);
    expect(ep.primeira_resposta_humana_em > ep.entrou_na_fila_em).toBe(true);
  });

  it("contato iniciado pela equipe não entra na fila; envio que falhou não é resposta", () => {
    abrir(4);
    envio(4, "user", "sent", ORG, SESSAO, `'${ATENDENTE_A}'`);
    expect(episodios(id(4, 4))[0].entrou_na_fila_em).toBeNull();
    clienteEscreve(4);
    envio(4, "user", "failed", ORG, SESSAO, `'${ATENDENTE_A}'`);
    expect(episodios(id(4, 4))[0].primeira_resposta_humana_em).toBeNull();
  });

  it("organização sem agente no ar: quem escreveu já está na fila", () => {
    abrir(5);
    clienteEscreve(5);
    const fila = (extra: string) =>
      conversas(GESTOR, "fila", extra).linhas.map((l: Json) => l.conversation_id);
    expect(fila("")).not.toContain(id(4, 5));
    expect(fila(", p_sem_automatico => true")).toContain(id(4, 5));
  });

  it("grupo não vira atendimento", () => {
    sql(`insert into public.contacts (id, organization_id, display_name, kind) values ('${id(3, 6)}', '${ORG}', 'Grupo', 'whatsapp_group');
         insert into public.conversations (id, organization_id, contact_id, channel_session_id, status, is_group)
           values ('${id(4, 6)}', '${ORG}', '${id(3, 6)}', '${SESSAO}', 'open', true);`);
    expect(episodios(id(4, 6))).toEqual([]);
  });

  it("registro quebrado não impede conversa nem mensagem de gravar", () => {
    sql("alter table public.atendimento_episodios rename to atendimento_episodios_fora;");
    try {
      abrir(7);
      clienteEscreve(7);
      envio(7, "user");
      passagem(7);
      expect(
        lastLine(
          sql(`select count(*) from public.messages where conversation_id = '${id(4, 7)}';`),
        ),
      ).toBe("1");
    } finally {
      sql("alter table public.atendimento_episodios_fora rename to atendimento_episodios;");
    }
  });
});

describe("isolamento", () => {
  beforeAll(() => {
    abrir(8, ORG_2, SESSAO_2);
    clienteEscreve(8);
    envio(8, "user", "sent", ORG_2, SESSAO_2);
    abrir(9, ORG, SESSAO, ATENDENTE_B);
    clienteEscreve(9);
    envio(9, "user", "sent", ORG, SESSAO, `'${ATENDENTE_B}'`);
  });

  it("gestor de outra organização não lê episódios nem contas, nos dois sentidos", () => {
    expect(atendimento(GESTOR_2).atual.entradas).toBe(0);
    expect(atendimento(GESTOR_2).equipe).toEqual([]);
    expect(atendimento(GESTOR, ORG_2).atual.entradas).toBe(0);
    expect(atendimento(GESTOR_2, ORG_2).atual.entradas).toBe(1);
    const visiveis = (u: string) =>
      como(
        u,
        "(select coalesce(jsonb_agg(distinct organization_id), '[]') from public.atendimento_episodios)",
      );
    expect(visiveis(GESTOR)).toEqual([ORG]);
    expect(visiveis(GESTOR_2)).toEqual([ORG_2]);
    expect(ia(ORG_2).atual).toMatchObject({ transferidas: 0, creditos: 0 });
  });

  it("atendente no modo 'só os seus' não vê a conversa do colega", () => {
    const vistas = (u: string) =>
      conversas(u, "entradas").linhas.map((l: Json) => l.conversation_id);
    expect(vistas(GESTOR)).toContain(id(4, 9));
    expect(vistas(ATENDENTE_B)).toContain(id(4, 9));
    expect(vistas(ATENDENTE_A)).not.toContain(id(4, 9));
  });

  it("ninguém escreve o registro pela REST; créditos só o servidor lê; anon não executa nada", () => {
    const out = sql(`
      select jsonb_build_object(
        'escrita', has_table_privilege('authenticated', 'public.atendimento_episodios', 'insert, update, delete'),
        'anon_tabela', has_table_privilege('anon', 'public.atendimento_episodios', 'select'),
        'anon', (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace
                  and (p.proname like 'fn\\_dashboard\\_%' or p.proname like 'fn\\_episodio\\_%')
                  and has_function_privilege('anon', p.oid, 'execute')),
        'logado_creditos', (select bool_or(has_function_privilege('authenticated', p.oid, 'execute')) from pg_proc p
                  where p.pronamespace = 'public'::regnamespace
                    and p.proname in ('fn_dashboard_ia', 'fn_dashboard_creditos',
                      'fn_episodio_da_conversa', 'fn_episodio_da_mensagem', 'fn_episodio_da_passagem')))::text;
    `);
    expect(JSON.parse(lastLine(out))).toEqual({
      escrita: false,
      anon_tabela: false,
      anon: 0,
      logado_creditos: false,
    });
  });
});
