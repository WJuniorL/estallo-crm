/**
 * OTIS NA PLATAFORMA (migration 0736), num Postgres real: o teto anti-loop cala
 * só a conversa que estourou (pelo código real do chamador) e o saldo que volta
 * não a religa; o alerta de custo abre uma vez, na plataforma; e o agregado do
 * admin separa o assistente, ignora compra de teste e conta o que não tem custo.
 */
import { randomUUID } from "node:crypto";

import pg from "pg";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

import { aplicarSaldoDeCoins, OtisAntiLoopError, type EntradaDoGate } from "@/lib/agent-engine/edge/llm/run-model-call";
import { silenciarPorAntiLoop } from "@/lib/otis/gate";

const PORT = Number(process.env.TEST_DB_PORT ?? 54329);
const pool = new pg.Pool({ connectionString: `postgresql://postgres:postgres@127.0.0.1:${PORT}/postgres`, max: 2 });

async function um<T = Record<string, unknown>>(sql: string, values: unknown[] = []): Promise<T> {
  return (await pool.query(sql, values)).rows[0] as T;
}
const quantos = async (sql: string, values: unknown[]) => Number((await um<{ n: string }>(sql, values)).n);

async function organizacao() {
  const org = randomUUID();
  const sessao = randomUUID();
  await pool.query(`insert into organizations (id, slug, legal_name, display_name) values ($1, $2, 'Laço', 'Laço')`, [org, `laco-${org}`]);
  await pool.query(
    `insert into channel_sessions (id, organization_id, waha_session_name, status, webhook_secret_encrypted)
     values ($1, $2, $3, 'WORKING', '\\x00'::bytea)`,
    [sessao, org, `laco-${sessao}`],
  );
  return { org, sessao };
}

async function conversa(o: { org: string; sessao: string }) {
  const contato = randomUUID();
  const id = randomUUID();
  await pool.query(`insert into contacts (id, organization_id, name, phone_number) values ($1, $2, 'Lead', $3)`, [
    contato,
    o.org,
    `+55119${Math.floor(Math.random() * 1e8).toString().padStart(8, "0")}`,
  ]);
  await pool.query(
    `insert into conversations (id, organization_id, contact_id, channel_session_id, status, is_group, last_inbound_at)
     values ($1, $2, $3, $4, 'open', false, now())`,
    [id, o.org, contato, o.sessao],
  );
  return { ...o, id, contato };
}

async function gasto(org: string, e: { contato?: string; coins?: number; custo?: number; purpose?: string; quando?: string }) {
  await pool.query(
    `insert into llm_calls (organization_id, contact_id, purpose, provider, model, coins, cost_cents, status, created_at)
     values ($1, $2, $3, 'openai', 'm', $4, $5, 'ok', now() - $6::interval)`,
    [org, e.contato ?? null, e.purpose ?? "agent_turn", e.coins ?? 0, e.custo ?? null, e.quando ?? "1 minute"],
  );
}

const estado = (id: string) =>
  um<{ calada: boolean | null; status: string; motivo: string | null; saldo: string | null; trava: boolean }>(
    `select c.bot_silenced_until = 'infinity' as calada, c.status, c.last_handoff_reason as motivo,
            c.coins_silenciada_em as saldo, k.force_human as trava
       from conversations c join contacts k on k.id = c.contact_id where c.id = $1`,
    [id],
  );

afterEach(() => vi.unstubAllEnvs());
afterAll(() => pool.end());

describe("teto anti-loop", () => {
  it("⭐ cala só a conversa que estourou, sem force_human e sem mensagem, e o saldo não a religa", async () => {
    const o = await organizacao();
    const laco = await conversa(o);
    const normal = await conversa(o);
    await pool.query(`insert into otis_saldos (organization_id, franquia_coins, franquia_concedida) values ($1, 100, 100)`, [o.org]);
    await gasto(o.org, { contato: laco.contato, coins: 500 });
    await gasto(o.org, { contato: normal.contato, coins: 5 });

    expect(await silenciarPorAntiLoop(pool, o.org, normal.id)).toBe(false);
    expect(await silenciarPorAntiLoop(pool, o.org, laco.id)).toBe(true);
    expect(await silenciarPorAntiLoop(pool, o.org, laco.id)).toBe(false);

    expect(await estado(laco.id)).toEqual({ calada: true, status: "pending", motivo: "limite_anti_loop", saldo: null, trava: false });
    expect(await estado(normal.id)).toMatchObject({ calada: null, status: "open" });
    expect(await quantos(`select count(*) n from agent_inbox_items where organization_id = $1 and kind = 'otis_anti_loop'`, [o.org])).toBe(1);
    expect(await quantos(`select count(*) n from conversation_notes where conversation_id = $1`, [laco.id])).toBe(1);
    expect(await quantos(`select count(*) n from messages where conversation_id = $1`, [laco.id])).toBe(0);

    // A recarga religa o que o SALDO desligou, nunca o que o anti-loop desligou.
    await pool.query(`update otis_saldos set recarga_coins = 5000 where organization_id = $1`, [o.org]);
    await pool.query(`select fn_otis_retomar($1)`, [o.org]);
    expect(await estado(laco.id)).toMatchObject({ calada: true, motivo: "limite_anti_loop" });
  });

  it("devolvida à IA por uma pessoa, a contagem recomeça", async () => {
    const o = await organizacao();
    const c = await conversa(o);
    await gasto(o.org, { contato: c.contato, coins: 500 });
    expect(await silenciarPorAntiLoop(pool, o.org, c.id)).toBe(true);
    await pool.query(`update conversations set bot_silenced_until = null, status = 'open', last_handoff_reason = null where id = $1`, [c.id]);
    expect(await silenciarPorAntiLoop(pool, o.org, c.id)).toBe(false);
  });

  it("consumo de mais de 24 h não conta; o teto da organização vale por hora; 0 desliga", async () => {
    const o = await organizacao();
    const velha = await conversa(o);
    const outra = await conversa(o);
    await gasto(o.org, { contato: velha.contato, coins: 900, quando: "25 hours" });
    expect(await silenciarPorAntiLoop(pool, o.org, velha.id)).toBe(false);

    // Indexação não tem contato: não entra no teto da organização.
    await gasto(o.org, { coins: 9000, purpose: "embedding_indexar" });
    expect(await silenciarPorAntiLoop(pool, o.org, velha.id)).toBe(false);

    await gasto(o.org, { contato: outra.contato, coins: 3000 });
    vi.stubEnv("OTIS_ANTILOOP_COINS_ORG_HORA", "0");
    expect(await silenciarPorAntiLoop(pool, o.org, velha.id)).toBe(false);
    vi.unstubAllEnvs();
    expect(await silenciarPorAntiLoop(pool, o.org, velha.id)).toBe(true);
  });

  it("não alcança conversa de outra organização", async () => {
    const a = await organizacao();
    const b = await organizacao();
    const daB = await conversa(b);
    await gasto(b.org, { contato: daB.contato, coins: 900 });
    expect(await silenciarPorAntiLoop(pool, a.org, daB.id)).toBe(false);
    expect(await estado(daB.id)).toMatchObject({ status: "open" });
  });
});

describe("teto anti-loop no portão de toda chamada cobrada", () => {
  const chamada = (org: string, contato: string, purpose: string) =>
    aplicarSaldoDeCoins({
      db: pool,
      organizationId: org,
      purpose,
      provider: "openai",
      model: "m",
      origem: "plataforma",
      input: { tenantId: org, leadId: contato, purpose, messages: [] },
    } as unknown as EntradaDoGate);

  it("⭐ follow-up e automação em laço: recusa, cala só aquela conversa, e a ajuda ao atendente segue", async () => {
    const o = await organizacao();
    const laco = await conversa(o);
    const normal = await conversa(o);
    await gasto(o.org, { contato: laco.contato, coins: 500, purpose: "followup_classify" });

    await expect(chamada(o.org, normal.contato, "followup_classify")).resolves.toBeUndefined();
    await expect(chamada(o.org, laco.contato, "followup_classify")).rejects.toBeInstanceOf(OtisAntiLoopError);
    // Já desligada: a automação continua recusada, sem esperar juntar outro teto.
    await expect(chamada(o.org, laco.contato, "automation_ai_message")).rejects.toBeInstanceOf(OtisAntiLoopError);
    await expect(chamada(o.org, laco.contato, "draft_suggestion")).resolves.toBeUndefined();

    expect(await estado(laco.id)).toMatchObject({ calada: true, status: "pending", motivo: "limite_anti_loop", trava: false });
    expect(await estado(normal.id)).toMatchObject({ status: "open" });
    expect(await quantos(`select count(*) n from messages where organization_id = $1`, [o.org])).toBe(0);
    expect(await quantos(`select count(*) n from agent_inbox_items where organization_id = $1 and kind = 'otis_anti_loop'`, [o.org])).toBe(1);
    expect(await quantos(`select count(*) n from llm_calls where organization_id = $1 and error_code = 'limite_anti_loop'`, [o.org])).toBe(2);
  });
});

describe("alerta de custo anormal", () => {
  const alertas = (org: string, status: string) =>
    quantos(
      `select count(*) n from agent_inbox_items where organization_id is null and kind = 'otis_custo_anormal' and ref_id = $1 and status = $2`,
      [org, status],
    );
  const rodar = () => pool.query(`select fn_otis_alertar_custo_anormal(3, 100)`);

  it("⭐ abre um na plataforma, não repete, e fecha quando o consumo volta", async () => {
    const pico = await organizacao();
    const constante = await organizacao();
    const irrisoria = await organizacao();
    // 13 dias a US$ 0,50 e hoje US$ 5,00.
    for (let d = 2; d <= 14; d++) await gasto(pico.org, { custo: 50, quando: `${d} days` });
    await gasto(pico.org, { custo: 500 });
    // Volume alto e estável: sem alerta.
    for (let d = 2; d <= 14; d++) await gasto(constante.org, { custo: 500, quando: `${d} days` });
    await gasto(constante.org, { custo: 500 });
    // Sem histórico, mas abaixo do piso.
    await gasto(irrisoria.org, { custo: 99 });

    await rodar();
    await rodar();
    expect(await alertas(pico.org, "open")).toBe(1);
    expect(await alertas(constante.org, "open")).toBe(0);
    expect(await alertas(irrisoria.org, "open")).toBe(0);

    await pool.query(`update llm_calls set created_at = now() - interval '2 days' where organization_id = $1`, [pico.org]);
    await rodar();
    expect(await alertas(pico.org, "open")).toBe(0);
    expect(await alertas(pico.org, "resolved")).toBe(1);
  });
});

describe("visão do admin", () => {
  it("⭐ fn_admin_uso soma acima de 1000 linhas e não conta contato pessoal", async () => {
    const o = await organizacao();
    const c = await conversa(o);
    const pessoal = await conversa(o);
    await pool.query(`update contacts set is_personal = true where id = $1`, [pessoal.contato]);
    for (const alvo of [{ c, n: 1200 }, { c: pessoal, n: 3 }]) {
      await pool.query(
        `insert into messages (organization_id, conversation_id, channel_session_id, contact_id, type, direction, status, body, sent_via, sent_at)
         select $1, $2, $3, $4, 'text', 'inbound', 'delivered', 'oi', 'external_device', now() from generate_series(1, $5::int)`,
        [o.org, alvo.c.id, o.sessao, alvo.c.contato, alvo.n],
      );
    }
    await pool.query(
      `insert into llm_calls (organization_id, purpose, provider, model, input_tokens, output_tokens, cost_cents, status)
       select $1, 'agent_turn', 'openai', 'm', 2, 3, 1, 'ok' from generate_series(1, 1100)`,
      [o.org],
    );

    const { uso } = await um<{ uso: { organizacoes: Record<string, unknown>; dias: Record<string, unknown> } }>(
      `select fn_admin_uso(now() - interval '1 day', $1) as uso`,
      [o.org],
    );
    const soma = { mensagens: 1200, conversas: 2, invocacoes: 1100, tokens: 5500, custo_cents: 1100 };
    expect(uso.organizacoes).toEqual({ [o.org]: soma });
    expect(Object.values(uso.dias)).toEqual([soma]);
  });

  it("⭐ soma consumo e vendas, separa o assistente, ignora compra de teste e conta chamada sem custo", async () => {
    const o = await organizacao();
    await gasto(o.org, { coins: 5, custo: 2 });
    await gasto(o.org, { coins: 5, custo: 1, purpose: "assistente_otis" });
    await gasto(o.org, { coins: 3, purpose: "transcricao_de_audio" });
    await pool.query(`select fn_otis_creditar_recarga($1, $2, 2500, 14700)`, [o.org, `cs_live_${o.org}`]);
    await pool.query(`select fn_otis_creditar_recarga($1, $2, 2500, 14700)`, [o.org, `cs_test_${o.org}`]);

    const { organization_id: _org, ...linha } = await um<Record<string, string>>(
      `select * from fn_admin_otis_uso(now() - interval '1 day') where organization_id = $1`,
      [o.org],
    );
    expect(Object.fromEntries(Object.entries(linha).map(([k, v]) => [k, Number(v)]))).toEqual({
      coins_consumidos: 13,
      coins_assistente: 5,
      chamadas: 3,
      chamadas_sem_custo: 1,
      custo_cents: 3,
      custo_assistente_cents: 1,
      coins_vendidos: 2500,
      recargas_cents: 14700,
      recargas_sem_valor: 0,
    });
  });

  it("as funções novas são só do servidor", async () => {
    const { rows } = await pool.query(
      `select p.proname from pg_proc p
        where p.proname in ('fn_admin_uso', 'fn_admin_otis_uso', 'fn_otis_anti_loop', 'fn_otis_alertar_custo_anormal', 'fn_otis_creditar_recarga')
          and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))`,
    );
    expect(rows).toEqual([]);
  });
});
