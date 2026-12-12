/**
 * O ASSISTENTE OTIS (migration 0735) num Postgres real: uma pergunta cobra uma
 * vez, as ferramentas leem só o que a RLS daria a quem perguntou, e a proposta
 * não está ao alcance da sessão. O modelo é simulado; o SQL é o de produção.
 */
import { randomUUID } from "node:crypto";

import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { sql } from "./psql-transporte";

const modelo = vi.hoisted(() => vi.fn());
vi.mock("@/lib/agent-engine/edge/llm/run-model-call", async (original) => ({
  ...(await original<object>()),
  runModelCall: modelo,
}));

import { SQL_SALDO_DE_COINS } from "../../lib/otis/gate";
import { responderAoOtis } from "../../lib/otis/assistente";
import { ferramentasDoOtis, lerComoUsuario } from "../../lib/otis/ferramentas";

const pool = new pg.Pool({
  connectionString: `postgresql://postgres:postgres@127.0.0.1:${process.env.TEST_DB_PORT ?? 54329}/postgres`,
  max: 4,
});

const ORG_A = randomUUID();
const ORG_B = randomUUID();
const DE_A = randomUUID();
const DE_B = randomUUID();
const PLANO = randomUUID();

const ultimaLinha = (saida: string) => saida.split("\n").filter(Boolean).at(-1) ?? "";
const um = (q: string) => ultimaLinha(sql(q));
const saldo = () => um(`select franquia_coins from otis_saldos where organization_id = '${ORG_A}';`);

const cobrar = (org: string, pergunta: string, purpose = "assistente_otis") =>
  sql(`insert into llm_calls (organization_id, otis_pergunta_id, purpose, provider, model, coins)
       values ('${org}', '${pergunta}', '${purpose}', 'openai', 'm', 5);`);

let conversa = "";
let mensagem = "";

beforeAll(() => {
  sql(`
    insert into auth.users (id, email) values
      ('${DE_A}', 'assist-a-${DE_A}@invariant.test'), ('${DE_B}', 'assist-b-${DE_B}@invariant.test');
    insert into organizations (id, slug, legal_name, display_name) values
      ('${ORG_A}', 'assist-a-${ORG_A}', 'Assist A', 'Assist A'),
      ('${ORG_B}', 'assist-b-${ORG_B}', 'Assist B', 'Assist B');
    insert into user_organizations (user_id, organization_id, role, accepted_at) values
      ('${DE_A}', '${ORG_A}', 'manager', now()), ('${DE_B}', '${ORG_B}', 'manager', now());
    insert into crm_pipelines (organization_id, name, slug, position) values
      ('${ORG_A}', 'Funil secreto de A', 'secreto-a', 9000),
      ('${ORG_B}', 'Funil secreto de B', 'secreto-b', 9000);
    insert into cobranca_planos (id, nome, preco_cents, intervalo, franquia_coins)
      values ('${PLANO}', 'Teste assistente', 1000, 'mes', 100);
    insert into cobranca_assinaturas (organization_id, plano_id) values ('${ORG_A}', '${PLANO}');
  `);
  conversa = um(`select conversation_id from public.fn_otis_conversa('${ORG_A}', '${DE_A}');`);
  mensagem = randomUUID();
  sql(`
    insert into public.messages
      (id, organization_id, conversation_id, channel_session_id, contact_id, external_id, type, direction, status, sent_via, sent_by_user_id, body, sent_at)
    select '${mensagem}', organization_id, id, channel_session_id, contact_id, 'assist-pergunta', 'text', 'outbound',
           'sent', 'user', '${DE_A}', 'como estão minhas vendas?', now()
      from public.conversations where id = '${conversa}';
  `);
});

afterAll(() => pool.end());

describe("cobrança por pergunta", () => {
  it("a mesma pergunta cobra uma vez; outra pergunta cobra de novo", () => {
    const p = randomUUID();
    cobrar(ORG_A, p);
    cobrar(ORG_A, p);
    expect(saldo()).toBe("95");
    cobrar(ORG_A, randomUUID());
    expect(saldo()).toBe("90");
  });

  it("o gate reconhece a pergunta já paga", () => {
    const p = randomUUID();
    cobrar(ORG_A, p);
    expect(
      um(`prepare g(uuid, uuid, text) as ${SQL_SALDO_DE_COINS};
          execute g('${ORG_A}', '${p}', 'assistente_otis');`),
    ).toBe("85|t");
  });

  it("origem_do_consumo separa o assistente dos agentes", () => {
    cobrar(ORG_B, randomUUID(), "agent_turn");
    cobrar(ORG_B, randomUUID());
    expect(
      um(`select string_agg(distinct origem_do_consumo, ',' order by origem_do_consumo)
            from llm_calls where organization_id = '${ORG_B}';`),
    ).toBe("agente,assistente_otis");
  });
});

describe("as ferramentas leem como a pessoa", () => {
  const vendas = async (organizationId: string, userId: string) => {
    const f = ferramentasDoOtis({ db: pool, organizationId, userId, papel: "manager", aoPropor: () => {} });
    return (await f.resumo_de_vendas!.execute!({ funil: "secreto" }, {} as never)) as string;
  };

  it("vê o funil da própria organização", async () => {
    const r = await vendas(ORG_A, DE_A);
    expect(r).toContain("Funil secreto de A");
    expect(r).not.toContain("secreto de B");
  });

  it("mesmo com a organização errada no servidor, a RLS não entrega a do vizinho", async () => {
    expect(await vendas(ORG_B, DE_A)).not.toContain("secreto de B");
  });

  it("atendimento e consumo rodam sob a sessão da pessoa", async () => {
    const f = ferramentasDoOtis({ db: pool, organizationId: ORG_A, userId: DE_A, papel: "manager", aoPropor: () => {} });
    await expect(f.resumo_de_atendimento!.execute!({}, {} as never)).resolves.toContain("escopo");
    await expect(f.consumo_de_ia!.execute!({}, {} as never)).resolves.toContain("Perguntar ao Otis");
  });

  it("a transação é somente leitura e a conexão volta sem a identidade", async () => {
    await expect(
      lerComoUsuario(pool, DE_A, (c) => c.query("update crm_pipelines set name = 'x'")),
    ).rejects.toThrow(/read-only/);
    const { rows } = await pool.query("select current_user as u");
    expect(rows[0].u).toBe("postgres");
  });
});

describe("a pergunta, do banco ao modelo", () => {
  it("monta o histórico do dono e chama o modelo com o papel lido do banco", async () => {
    modelo.mockResolvedValue({ result: { text: "ok" } });
    const r = await responderAoOtis(
      { organizationId: ORG_A, userId: DE_A, conversationId: conversa, messageId: mensagem, idioma: "pt-BR" },
      pool,
    );
    expect(r.texto).toBe("ok");
    const input = modelo.mock.calls[0]![2];
    expect(input.messages).toEqual([{ role: "user", content: "como estão minhas vendas?" }]);
    expect(Object.keys(input.tools)).toContain("propor_criar_funil");
    expect(Object.keys(input.tools)).not.toContain("plano_da_empresa");
  });

  it("quem não é membro não chega ao modelo", async () => {
    modelo.mockClear();
    await responderAoOtis(
      { organizationId: ORG_A, userId: DE_B, conversationId: conversa, messageId: mensagem, idioma: "pt-BR" },
      pool,
    );
    expect(modelo).not.toHaveBeenCalled();
  });
});

describe("a proposta é só do servidor", () => {
  const como = (papel: string, q: string) =>
    sql(`set role ${papel}; select set_config('request.jwt.claims', '{"sub":"${DE_A}"}', false); ${q}`);

  it("nem o próprio dono lê, cria ou reabre uma proposta pela sessão", () => {
    sql(`insert into otis_propostas (pergunta_id, organization_id, user_id, acao, dados, expira_em)
         values ('${mensagem}', '${ORG_A}', '${DE_A}', 'criar_funil', '{"name":"x"}', now() + interval '1 hour');`);
    for (const papel of ["authenticated", "anon"]) {
      expect(() => como(papel, "select * from otis_propostas;")).toThrow(/permission denied/);
      expect(() => como(papel, "update otis_propostas set usada_em = null;")).toThrow(/permission denied/);
    }
  });

  it("ação fora da lista é recusada pelo banco", () => {
    expect(() => sql(`update otis_propostas set acao = 'apagar_tudo';`)).toThrow(/check/i);
  });
});
