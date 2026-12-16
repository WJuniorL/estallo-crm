import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { seedGov } from "./gov-helpers";

/**
 * 0744 — a retenção do histórico alcança as Regras. Dois relógios por organização (o mesmo
 * `settings.automations.retention` do Follow-up): os dados detalhados somem no curto, a execução
 * inteira no longo — e quem ainda está vivo nunca é tocado.
 */
if (!process.env.TEST_DB_CONTAINER) throw new Error("Rode com pnpm test:db");
const pool = new pg.Pool({
  connectionString: `postgresql://postgres:postgres@127.0.0.1:${Number(process.env.TEST_DB_PORT ?? 54329)}/postgres`,
  max: 4,
});
beforeAll(() => seedGov());
afterAll(() => pool.end());

async function org(settings: object = {}): Promise<string> {
  const id = randomUUID();
  await pool.query(
    "insert into organizations(id,slug,display_name,legal_name,status,settings) values($1,$2,'T','T','active',$3)",
    [id, `o-${id.slice(0, 8)}`, JSON.stringify(settings)],
  );
  return id;
}
async function regra(orgId: string): Promise<string> {
  const id = randomUUID();
  await pool.query(
    "insert into automation_rules(id,organization_id,name,trigger_event,actions) values($1,$2,'R','lead.created','[]')",
    [id, orgId],
  );
  return id;
}
/** Uma execução que terminou há `dias`, com dado pessoal no snapshot, no estado e num passo. */
async function terminada(orgId: string, ruleId: string, dias: number, status = "success"): Promise<string> {
  const id = randomUUID();
  const quando = new Date(Date.now() - dias * 86_400_000).toISOString();
  await pool.query(
    `insert into automation_rule_runs(id,organization_id,rule_id,status,created_at,completed_at,event_snapshot,state,actions_result)
     values($1,$2,$3,$4,$5,$5,'{"id":"e1","payload":{"nome":"Bia"},"metadata":{"k":1}}','{"resposta":"Bia"}',
            '[{"type":"send","status":"success","detail":{"texto":"oi Bia"}}]')`,
    [id, orgId, ruleId, status, quando],
  );
  await pool.query(
    "insert into automation_run_steps(organization_id,run_id,position,action_type,status,result) values($1,$2,0,'send','success','{\"texto\":\"oi Bia\"}')",
    [orgId, id],
  );
  return id;
}
const payloads = async (dias = 30) =>
  Number((await pool.query("select fn_expurgar_payloads_de_regras($1, 1000) n", [dias])).rows[0].n);
const execucoes = async (dias = 180) =>
  Number((await pool.query("select fn_expurgar_execucoes_de_regras($1, 1000) n", [dias])).rows[0].n);

describe("0744 — o prazo curto apaga o detalhe, e só dele", () => {
  it("zera snapshot, estado e resultado do passo; mantém a prova de que rodou; e não repete o trabalho", async () => {
    const o = await org();
    const r = await regra(o);
    const velha = await terminada(o, r, 45);
    const recente = await terminada(o, r, 5);
    expect(await payloads()).toBeGreaterThanOrEqual(1);

    const { rows } = await pool.query("select * from automation_rule_runs where id = $1", [velha]);
    expect(JSON.stringify(rows[0])).not.toContain("Bia");
    expect(rows[0].event_snapshot.id).toBe("e1");
    expect(rows[0].actions_result[0]).toEqual({ type: "send", status: "success" });
    expect(rows[0].payload_expired_at).not.toBeNull();
    const passo = await pool.query("select result from automation_run_steps where run_id = $1", [velha]);
    expect(passo.rows[0].result).toEqual({});

    const intacta = await pool.query("select state, payload_expired_at from automation_rule_runs where id = $1", [recente]);
    expect(intacta.rows[0].state).toEqual({ resposta: "Bia" });
    expect(intacta.rows[0].payload_expired_at).toBeNull();
    // Segunda rodada: nada novo para esta organização.
    const de = await pool.query("select count(*)::int n from automation_rule_runs where organization_id = $1 and payload_expired_at is not null", [o]);
    expect(de.rows[0].n).toBe(1);
  });

  it("quem espera, pausou ou roda nunca é tocado, por mais velho que seja", async () => {
    const o = await org();
    const r = await regra(o);
    for (const status of ["waiting", "waiting_reply", "paused", "running"]) {
      const id = randomUUID();
      await pool.query(
        `insert into automation_rule_runs(id,organization_id,rule_id,status,created_at,next_eval_at,state)
         values($1,$2,$3,$4, now() - interval '400 days', case when $4 <> 'paused' then now() else null end, '{"x":"vivo"}')`,
        [id, o, r, status],
      );
    }
    await payloads();
    await execucoes();
    const { rows } = await pool.query("select status, state from automation_rule_runs where organization_id = $1", [o]);
    expect(rows).toHaveLength(4);
    expect(rows.every((x) => x.state.x === "vivo")).toBe(true);
  });

  it("o prazo é da organização: quem guardou 365 dias não perde o detalhe de 45", async () => {
    const longa = await org({ automations: { retention: { payload_days: 365, metadata_days: 730 } } });
    const padrao = await org();
    const a = await terminada(longa, await regra(longa), 45);
    const b = await terminada(padrao, await regra(padrao), 45);
    await payloads();
    expect((await pool.query("select payload_expired_at from automation_rule_runs where id = $1", [a])).rows[0].payload_expired_at).toBeNull();
    expect((await pool.query("select payload_expired_at from automation_rule_runs where id = $1", [b])).rows[0].payload_expired_at).not.toBeNull();
  });
});

describe("0744 — o prazo longo apaga a execução inteira", () => {
  it("apaga a vencida com os passos em cascata e deixa a de dentro do prazo", async () => {
    const o = await org();
    const r = await regra(o);
    const vencida = await terminada(o, r, 200);
    const dentro = await terminada(o, r, 100);
    expect(await execucoes()).toBeGreaterThanOrEqual(1);
    expect((await pool.query("select 1 from automation_rule_runs where id = $1", [vencida])).rowCount).toBe(0);
    expect((await pool.query("select 1 from automation_run_steps where run_id = $1", [vencida])).rowCount).toBe(0);
    expect((await pool.query("select 1 from automation_rule_runs where id = $1", [dentro])).rowCount).toBe(1);
  });
});

describe("0744 — segurança", () => {
  it("anon e authenticated não executam as podas; service_role executa", async () => {
    for (const papel of ["anon", "authenticated"]) {
      const c = await pool.connect();
      try {
        await c.query(`set role ${papel}`);
        await expect(c.query("select fn_expurgar_payloads_de_regras(30, 10)")).rejects.toThrow(/permission denied/);
        await expect(c.query("select fn_expurgar_execucoes_de_regras(180, 10)")).rejects.toThrow(/permission denied/);
      } finally {
        await c.query("reset role");
        c.release();
      }
    }
    const c = await pool.connect();
    try {
      await c.query("set role service_role");
      await expect(c.query("select fn_expurgar_payloads_de_regras(30, 10)")).resolves.toBeTruthy();
    } finally {
      await c.query("reset role");
      c.release();
    }
  });
});
