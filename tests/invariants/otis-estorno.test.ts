import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, describe, expect, it } from "vitest";

const pool = new pg.Pool({
  connectionString: `postgresql://postgres:postgres@127.0.0.1:${process.env.TEST_DB_PORT ?? 54329}/postgres`,
});

async function empresa(franquia = 100) {
  const id = randomUUID();
  await pool.query("insert into organizations (id, slug, display_name, legal_name) values ($1::uuid, $1::uuid::text, 'Estorno', 'Estorno')", [id]);
  await pool.query("insert into otis_saldos (organization_id, franquia_coins) values ($1, $2)", [id, franquia]);
  return id;
}

async function comprar(org: string, sufixo: string, dias: number) {
  const sessao = `cs_live_${sufixo}`;
  await pool.query("select public.fn_otis_creditar_recarga($1, $2, 2500, 14700)", [org, sessao]);
  const { rows } = await pool.query<{ id: string }>(
    "update otis_movimentos set created_at = now() - ($3::integer * interval '1 day') where organization_id = $1 and chave_idem = 'recarga:' || $2 returning id",
    [org, sessao, dias],
  );
  return rows[0]!.id;
}

async function consumir(org: string, coins: number) {
  await pool.query(
    "insert into llm_calls (organization_id, purpose, provider, model, coins, status) values ($1, 'agent_turn', 'openai', 'teste', $2, 'ok')",
    [org, coins],
  );
}

async function saldo(org: string) {
  return (await pool.query<{ recarga_coins: number }>("select recarga_coins from otis_saldos where organization_id = $1", [org])).rows[0]?.recarga_coins;
}

async function estorno(org: string, compra: string, operacao: string, referencia?: string, tentativa?: string) {
  const { rows } = await pool.query<{ efeito: { estado: string; tentativa?: string; mudou?: boolean; usados?: number } }>(
    "select fn_otis_estorno_da_recarga($1, $2, $3, $4, $5) as efeito",
    [org, compra, operacao, referencia ?? null, tentativa ?? null],
  );
  return rows[0]!.efeito;
}

afterAll(() => pool.end());

describe("estorno de Otis Coins", () => {
  it.each([
    ["anon", false],
    ["authenticated", false],
    ["service_role", true],
  ] as const)("limita a leitura dos estornos a service_role (papel %s)", async (papel, podeLer) => {
    const org = await empresa();
    const compra = await comprar(org, `acesso-${papel}`, 1);
    await estorno(org, compra, "reservar");
    const cliente = await pool.connect();
    try {
      await cliente.query("begin");
      await cliente.query(`set local role ${papel}`);
      const ler = cliente.query("select movimento_id from public.otis_recarga_estornos where organization_id = $1", [org]);
      if (podeLer) {
        expect((await ler).rows).toEqual([{ movimento_id: compra }]);
      } else {
        await expect(ler).rejects.toMatchObject({ code: "42501" });
      }
    } finally {
      await cliente.query("rollback");
      cliente.release();
    }
  });

  it("usa a franquia antes do pacote mais antigo e aceita os 20 coins exatos", async () => {
    const org = await empresa();
    const antiga = await comprar(org, "antiga", 2);
    await comprar(org, "nova", 1);
    await consumir(org, 120);
    const duasReservas = await Promise.all([estorno(org, antiga, "reservar"), estorno(org, antiga, "reservar")]);
    expect(duasReservas.map((r) => r.tentativa)).toEqual([duasReservas[0]?.tentativa, duasReservas[0]?.tentativa]);
    expect(duasReservas[0]).toMatchObject({ usados: 20, estado: "reservado" });
    expect(await saldo(org)).toBe(2500);
    expect(await estorno(org, antiga, "confirmar", "re_antiga")).toMatchObject({ estado: "confirmado", mudou: true });
    expect(await estorno(org, antiga, "confirmar", "re_antiga")).toMatchObject({ estado: "confirmado", mudou: false });
    expect(await saldo(org)).toBe(2500);
  });

  it("recusa 21 coins no admin, mas aplica e avisa se a Stripe confirmar", async () => {
    const org = await empresa(0);
    const compra = await comprar(org, "externa", 1);
    await consumir(org, 21);
    expect(await estorno(org, compra, "reservar")).toMatchObject({ estado: "uso_excedido", usados: 21 });
    expect(await saldo(org)).toBe(2479);
    expect(await estorno(org, compra, "confirmar", "re_externo")).toMatchObject({ estado: "confirmado", mudou: true });
    expect(await saldo(org)).toBe(0);
    const aviso = await pool.query("select id from agent_inbox_items where organization_id is null and ref_id = $1 and ref_kind = 'otis_recarga'", [compra]);
    expect(aviso.rowCount).toBe(1);
  });

  it("devolve a reserva uma vez quando a tentativa falha e barra recarga de outra empresa", async () => {
    const org = await empresa();
    const outro = await empresa();
    const compra = await comprar(org, "falha", 1);
    expect(await estorno(outro, compra, "reservar")).toEqual({ estado: "ausente" });
    const reserva = await estorno(org, compra, "reservar");
    expect(await saldo(org)).toBe(0);
    expect(await estorno(org, compra, "cancelar", undefined, reserva.tentativa)).toMatchObject({ estado: "cancelado" });
    expect(await estorno(org, compra, "cancelar", undefined, reserva.tentativa)).toEqual({ estado: "ignorado" });
    expect(await saldo(org)).toBe(2500);
  });
});
