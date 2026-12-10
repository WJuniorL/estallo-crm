/**
 * OTIS COINS ZERADO E A RETOMADA (migration 0731), num Postgres real: a conversa
 * que chega sem saldo vai para a fila humana pelo CÓDIGO REAL do drain, sem job,
 * sem mensagem ao cliente e sem `force_human`; o saldo que volta religa só o que
 * o sistema desligou, uma vez, e só na própria organização.
 */
import { randomUUID } from "node:crypto";

import pg from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { drainTick } from "@/lib/agent-engine/edge/crm/drain";
import { createLogger } from "@/lib/agent-engine/obs/logger";
import { coinsDaChamada } from "@/lib/otis/precos";

const PORT = Number(process.env.TEST_DB_PORT ?? 54329);
const pool = new pg.Pool({ connectionString: `postgresql://postgres:postgres@127.0.0.1:${PORT}/postgres`, max: 2 });
const log = createLogger();
const KNOBS = { batchSize: 50, intervalMs: 100, idleIntervalMs: 100, debounceMs: 0, reapTimeoutMs: 300_000 };

const ATENDIMENTO = coinsDaChamada("agent_turn");
const PLANO = randomUUID();

async function um<T = Record<string, unknown>>(sql: string, values: unknown[] = []): Promise<T> {
  return (await pool.query(sql, values)).rows[0] as T;
}

/** Organização com agente publicado numa sessão e saldo (null = isenta). */
async function organizacao(saldo: number | null, locale = "pt-BR") {
  const org = randomUUID();
  const sessao = randomUUID();
  const agente = randomUUID();
  const versao = randomUUID();
  await pool.query(
    `insert into organizations (id, slug, legal_name, display_name, locale) values ($1, $2, 'Zero', 'Zero', $3)`,
    [org, `zero-${org}`, locale],
  );
  await pool.query(
    `insert into channel_sessions (id, organization_id, waha_session_name, status, webhook_secret_encrypted)
     values ($1, $2, $3, 'WORKING', '\\x00'::bytea)`,
    [sessao, org, `zero-${sessao}`],
  );
  await pool.query(`insert into ai_agents (id, organization_id, name, system_prompt) values ($1, $2, 'A', 'atenda')`, [agente, org]);
  await pool.query(
    `insert into ai_agent_versions (id, organization_id, agent_id, version_number, system_prompt, provider, model, channel_session_id, status, published_at)
     values ($1, $2, $3, 1, 'atenda', 'anthropic', 'claude-sonnet-4-6', $4, 'published', now())`,
    [versao, org, agente, sessao],
  );
  await pool.query(`update ai_agents set published_version_id = $1 where id = $2`, [versao, agente]);
  if (saldo !== null) {
    await pool.query(`insert into otis_saldos (organization_id, franquia_coins, franquia_concedida) values ($1, $2, 100)`, [org, saldo]);
  }
  return { org, sessao };
}

/** Conversa nova com uma mensagem do cliente sem resposta. */
async function conversa(o: { org: string; sessao: string }) {
  const contato = randomUUID();
  const id = randomUUID();
  const mensagem = randomUUID();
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
  await pool.query(
    `insert into messages (id, organization_id, conversation_id, channel_session_id, contact_id, type, direction, status, body, sent_via, sent_at)
     values ($1, $2, $3, $4, $5, 'text', 'inbound', 'delivered', 'oi', 'external_device', now())`,
    [mensagem, o.org, id, o.sessao, contato],
  );
  return { ...o, id, contato, mensagem };
}
type Conversa = Awaited<ReturnType<typeof conversa>>;

async function chegaMensagem(c: Conversa) {
  const evento = await um<{ id: string }>(
    `insert into event_log (organization_id, event_type, entity_kind, entity_id, payload, status)
     values ($1::uuid, 'ai_agent.dispatch_requested', 'message', $2::uuid,
             jsonb_build_object('conversation_id', $3::text, 'contact_id', $4::text,
                                'channel_session_id', $5::text, 'inbound_message_id', $2::text), 'pending')
     returning id`,
    [c.org, c.mensagem, c.id, c.contato, c.sessao],
  );
  await drainTick(pool, KNOBS, log);
  return (await um<{ n: number }>(`select count(*)::int as n from job_queue where source_event_id = $1`, [evento.id])).n;
}

const estado = (c: Conversa) =>
  um<{ silencio: string | null; status: string; motivo: string | null; marcada: boolean; trava: boolean }>(
    `select cv.bot_silenced_until::text as silencio, cv.status, cv.last_handoff_reason as motivo,
            cv.coins_silenciada_em is not null as marcada, ct.force_human as trava
       from conversations cv join contacts ct on ct.id = cv.contact_id where cv.id = $1`,
    [c.id],
  );

const contar = async (tabela: string, onde: string, values: unknown[]) =>
  (await um<{ n: number }>(`select count(*)::int as n from ${tabela} where ${onde}`, values)).n;
const notas = (c: Conversa) => contar("conversation_notes", "conversation_id = $1", [c.id]);
const avisos = (org: string, kind: string, status = "open") =>
  contar("agent_inbox_items", "organization_id = $1 and kind = $2 and status = $3", [org, kind, status]);
const recarregar = (org: string, coins: number) =>
  pool.query(`update otis_saldos set recarga_coins = recarga_coins + $2 where organization_id = $1`, [org, coins]);

beforeAll(async () => {
  await pool.query(`insert into cobranca_planos (id, nome, preco_cents, intervalo, franquia_coins) values ($1, 'Zeramento', 1000, 'mes', 100)`, [PLANO]);
});
afterEach(() => vi.unstubAllEnvs());
afterAll(async () => {
  await pool.end();
});

describe("Otis Coins zerado: a conversa que chega", () => {
  it("o preço do banco é o do catálogo", async () => {
    expect((await um<{ p: number }>("select fn_otis_preco_do_atendimento() as p")).p).toBe(ATENDIMENTO);
  });

  it("em avisar (o padrão) e em off nada é desligado", async () => {
    const o = await organizacao(0);
    for (const chave of ["avisar", "off", ""]) {
      vi.stubEnv("OTIS_COINS_ENFORCEMENT", chave);
      const c = await conversa(o);
      expect(await chegaMensagem(c)).toBe(1);
      expect(await estado(c)).toMatchObject({ silencio: null, marcada: false, status: "open" });
    }
  });

  it("organização isenta e saldo que cobre seguem para a IA", async () => {
    vi.stubEnv("OTIS_COINS_ENFORCEMENT", "bloquear");
    for (const saldo of [null, ATENDIMENTO]) {
      const c = await conversa(await organizacao(saldo));
      expect(await chegaMensagem(c)).toBe(1);
      expect((await estado(c)).marcada).toBe(false);
    }
  });

  it("sem saldo: fila humana, uma nota, uma passagem, um aviso, nada ao cliente e sem force_human", async () => {
    vi.stubEnv("OTIS_COINS_ENFORCEMENT", "bloquear");
    const o = await organizacao(ATENDIMENTO - 1);
    const a = await conversa(o);
    const b = await conversa(o);
    expect(await chegaMensagem(a)).toBe(0);
    expect(await chegaMensagem(a)).toBe(0); // segunda mensagem: não repete a nota
    expect(await chegaMensagem(b)).toBe(0);

    expect(await estado(a)).toEqual({ silencio: "infinity", status: "pending", motivo: "saldo_de_otis_coins_zerado", marcada: true, trava: false });
    expect(await notas(a)).toBe(1);
    expect(await notas(b)).toBe(1);
    expect(await contar("passagens_de_atendimento", "conversation_id = $1 and motivo_codigo = 'otis_coins_zerado'", [a.id])).toBe(1);
    expect(await avisos(o.org, "otis_coins_zerado")).toBe(1);
    expect(await contar("messages", "organization_id = $1 and direction = 'outbound'", [o.org])).toBe(0);
  });

  it("a nota sai no idioma da organização", async () => {
    vi.stubEnv("OTIS_COINS_ENFORCEMENT", "bloquear");
    const c = await conversa(await organizacao(0, "es"));
    await chegaMensagem(c);
    expect((await um<{ body: string }>(`select body from conversation_notes where conversation_id = $1`, [c.id])).body).toMatch(/^Tus Otis Coins/);
  });
});

describe("Otis Coins zerado: a retomada", () => {
  it("o saldo que volta religa o desligado pelo sistema, e só ele; a segunda reposição não faz nada", async () => {
    vi.stubEnv("OTIS_COINS_ENFORCEMENT", "bloquear");
    const o = await organizacao(0);
    const vizinha = await organizacao(0);
    const [volta, pausadaDeProposito, assumida, travada, respondida] = [
      await conversa(o), await conversa(o), await conversa(o), await conversa(o), await conversa(o),
    ];
    const daVizinha = await conversa(vizinha);

    // desligada por uma pessoa antes do saldo acabar: nunca ganha o marcador
    await pool.query(`update conversations set bot_silenced_until = 'infinity', last_handoff_reason = 'pausado' where id = $1`, [pausadaDeProposito.id]);
    for (const c of [volta, pausadaDeProposito, assumida, travada, respondida, daVizinha]) await chegaMensagem(c);
    expect((await estado(pausadaDeProposito)).marcada).toBe(false);

    // durante o saldo zero: um atendente assume (e solta), uma trava humana, uma resposta pelo celular
    const atendente = randomUUID();
    await pool.query(`insert into auth.users (id, email) values ($1, $2)`, [atendente, `${atendente}@x.test`]);
    await pool.query(`insert into conversation_assignment_events (organization_id, conversation_id, to_user_id, reason) values ($1, $2, $3, 'claim')`, [o.org, assumida.id, atendente]);
    await pool.query(`update contacts set force_human = true where id = $1`, [travada.contato]);
    await pool.query(
      `insert into messages (organization_id, conversation_id, channel_session_id, contact_id, type, direction, status, body, sent_via, sent_at)
       values ($1, $2, $3, $4, 'text', 'outbound', 'sent', 'já te atendo', 'external_device', now())`,
      [o.org, respondida.id, o.sessao, respondida.contato],
    );

    // reposição que ainda não cobre um atendimento
    await recarregar(o.org, ATENDIMENTO - 1);
    expect((await estado(volta)).marcada).toBe(true);

    await recarregar(o.org, 100);
    expect(await estado(volta)).toEqual({ silencio: null, status: "open", motivo: null, marcada: false, trava: false });
    for (const c of [pausadaDeProposito, assumida, travada, respondida]) {
      expect(await estado(c)).toMatchObject({ silencio: "infinity", marcada: false });
    }
    expect(await contar("passagens_de_atendimento", "conversation_id = $1 and reconhecido_em is null", [volta.id])).toBe(0);
    expect(await avisos(o.org, "otis_coins_zerado")).toBe(0);
    expect(await avisos(o.org, "otis_coins_retomado")).toBe(1);

    // idempotência: chamar de novo e repor de novo não avisa duas vezes
    expect((await um<{ n: number }>(`select fn_otis_retomar($1) as n`, [o.org])).n).toBe(0);
    await recarregar(o.org, 100);
    expect(await avisos(o.org, "otis_coins_retomado")).toBe(1);

    // isolamento: a vizinha continua desligada
    expect(await estado(daVizinha)).toMatchObject({ silencio: "infinity", marcada: true });
    expect(await avisos(vizinha.org, "otis_coins_retomado")).toBe(0);

    // a mensagem antiga não vira job; a próxima vira
    expect(await contar("job_queue", "organization_id = $1", [o.org])).toBe(0);
    expect(await chegaMensagem(volta)).toBe(1);
  });

  it("o rodízio não é pessoa assumindo: o silêncio sai, o dono fica e a IA volta quando ele soltar", async () => {
    vi.stubEnv("OTIS_COINS_ENFORCEMENT", "bloquear");
    const o = await organizacao(0);
    const atendente = randomUUID();
    await pool.query(`insert into auth.users (id, email) values ($1, $2)`, [atendente, `${atendente}@x.test`]);
    await pool.query(`insert into user_organizations (user_id, organization_id, role) values ($1, $2, 'agent')`, [atendente, o.org]);
    const parada = await conversa(o);
    const respondida = await conversa(o);
    for (const c of [parada, respondida]) {
      await chegaMensagem(c);
      await pool.query(`select fn_conversation_assign($1, $2, $3, 'routing')`, [o.org, c.id, atendente]);
      expect(await estado(c)).toMatchObject({ silencio: "infinity", status: "claimed", marcada: true });
    }
    await pool.query(
      `insert into messages (organization_id, conversation_id, channel_session_id, contact_id, type, direction, status, body, sent_via, sent_at)
       values ($1, $2, $3, $4, 'text', 'outbound', 'sent', 'oi, sou eu', 'user', now())`,
      [o.org, respondida.id, o.sessao, respondida.contato],
    );

    await recarregar(o.org, 100);

    expect(await estado(parada)).toMatchObject({ silencio: null, motivo: null, status: "claimed", marcada: false });
    expect(await estado(respondida)).toMatchObject({ silencio: "infinity", marcada: false });
    // quem atende ainda é a pessoa: o aviso não anuncia automático que não voltou
    expect(await avisos(o.org, "otis_coins_retomado")).toBe(0);
    await pool.query(`select fn_conversation_assign($1, $2, null, 'release')`, [o.org, parada.id]);
    expect(await estado(parada)).toMatchObject({ silencio: null, status: "open" });
  });

  it("sair de bloquear com saldo zero: fn_otis_retomar religa sem o saldo subir", async () => {
    vi.stubEnv("OTIS_COINS_ENFORCEMENT", "bloquear");
    const o = await organizacao(0);
    const c = await conversa(o);
    await chegaMensagem(c);
    expect((await um<{ n: number }>(`select fn_otis_retomar($1) as n`, [o.org])).n).toBe(1);
    expect(await estado(c)).toMatchObject({ silencio: null, marcada: false, status: "open" });
  });

  it("a virada de ciclo e a perda do saldo (isenta) também religam", async () => {
    vi.stubEnv("OTIS_COINS_ENFORCEMENT", "bloquear");
    const comPlano = await organizacao(null);
    await pool.query(`insert into cobranca_assinaturas (organization_id, plano_id) values ($1, $2)`, [comPlano.org, PLANO]);
    await pool.query(`update otis_saldos set franquia_coins = 0, ciclo_inicio = now() - interval '40 days' where organization_id = $1`, [comPlano.org]);
    const viraIsenta = await organizacao(0);
    const a = await conversa(comPlano);
    const b = await conversa(viraIsenta);
    await chegaMensagem(a);
    await chegaMensagem(b);
    expect([(await estado(a)).marcada, (await estado(b)).marcada]).toEqual([true, true]);

    await pool.query("select fn_otis_virar_ciclos()");
    await pool.query(`delete from otis_saldos where organization_id = $1`, [viraIsenta.org]);

    expect((await estado(a)).silencio).toBeNull();
    expect((await estado(b)).silencio).toBeNull();
  });

  it("apagar a organização com conversa desligada não quebra", async () => {
    vi.stubEnv("OTIS_COINS_ENFORCEMENT", "bloquear");
    const o = await organizacao(0);
    await chegaMensagem(await conversa(o));
    await expect(pool.query(`delete from organizations where id = $1`, [o.org])).resolves.toBeTruthy();
  });

  it("authenticated e anon não chamam o desligamento nem a retomada", async () => {
    const { rows } = await pool.query(
      `select p.proname, r.rolname from pg_proc p, pg_roles r
        where p.proname in ('fn_otis_silenciar', 'fn_otis_retomar') and r.rolname in ('anon', 'authenticated')
          and has_function_privilege(r.rolname, p.oid, 'execute')`,
    );
    expect(rows).toEqual([]);
  });
});
