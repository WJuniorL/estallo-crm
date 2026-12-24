import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { GOV_ORG, GOV_ADMIN, countAs, seedGov } from "./gov-helpers";

/**
 * 0743 — as regras passam a poder esperar. O que o banco precisa garantir, e que o executor assume:
 * a fila vencida (rodízio, só org ativa, SKIP LOCKED), uma execução viva por contato e regra, o passo
 * reservado uma vez só, o relógio obrigatório de quem espera, e o isolamento entre organizações.
 */
if (!process.env.TEST_DB_CONTAINER) throw new Error("Rode com pnpm test:db");
const pool = new pg.Pool({
  connectionString: `postgresql://postgres:postgres@127.0.0.1:${Number(process.env.TEST_DB_PORT ?? 54329)}/postgres`,
  max: 4,
});
beforeAll(() => seedGov());
afterAll(() => pool.end());

async function org(status = "active"): Promise<string> {
  const id = randomUUID();
  await pool.query(
    "insert into organizations(id,slug,display_name,legal_name,status) values($1,$2,'T','T',$3)",
    [id, `o-${id.slice(0, 8)}`, status],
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
async function contato(orgId: string): Promise<string> {
  const id = randomUUID();
  await pool.query("insert into contacts(id,organization_id,name,display_name) values($1,$2,'C','C')", [id, orgId]);
  return id;
}
async function run(orgId: string, ruleId: string, o: Record<string, unknown> = {}): Promise<string> {
  const id = randomUUID();
  const v = {
    status: "waiting",
    next_eval_at: new Date(Date.now() - 60_000).toISOString(),
    contact_id: null,
    holds_contact: false,
    ...o,
  };
  await pool.query(
    "insert into automation_rule_runs(id,organization_id,rule_id,status,next_eval_at,contact_id,holds_contact) values($1,$2,$3,$4,$5,$6,$7)",
    [id, orgId, ruleId, v.status, v.next_eval_at, v.contact_id, v.holds_contact],
  );
  return id;
}
const claim = async (limit = 50) =>
  (await pool.query("select id from fn_claim_due_automation_runs($1, 300)", [limit])).rows.map((r) => r.id as string);

describe("0743 — fila das execuções que esperam", () => {
  it("pega só o vencido e solta o lease: a segunda chamada não devolve o mesmo run", async () => {
    const o = await org();
    const r = await regra(o);
    const vencido = await run(o, r);
    const futuro = await run(o, r, { next_eval_at: new Date(Date.now() + 3_600_000).toISOString() });
    const primeira = await claim();
    expect(primeira).toContain(vencido);
    expect(primeira).not.toContain(futuro);
    expect(await claim()).not.toContain(vencido);
  });

  it("organização parada não tem execução retomada", async () => {
    const o = await org("suspended");
    const r = await regra(o);
    const parado = await run(o, r);
    expect(await claim()).not.toContain(parado);
  });

  it("dois workers ao mesmo tempo nunca pegam o mesmo run", async () => {
    const o = await org();
    const r = await regra(o);
    const ids = await Promise.all(Array.from({ length: 12 }, () => run(o, r)));
    const [a, b] = await Promise.all([claim(100), claim(100)]);
    const meus = (xs: string[]) => xs.filter((x) => ids.includes(x));
    expect(meus(a).length + meus(b).length).toBe(ids.length);
    expect(meus(a).filter((x) => b.includes(x))).toEqual([]);
  });

  it("uma org com fila grande não esgota o lote das outras (rodízio)", async () => {
    const grande = await org();
    const pequena = await org();
    const rg = await regra(grande);
    const rp = await regra(pequena);
    for (let i = 0; i < 6; i++) await run(grande, rg);
    const unico = await run(pequena, rp);
    expect(await claim(3)).toContain(unico);
  });
});

describe("0743 — uma execução viva por contato e regra", () => {
  it("o segundo run vivo do mesmo contato na mesma regra é recusado; outro contato, outra regra e run terminado passam", async () => {
    const o = await org();
    const r = await regra(o);
    const r2 = await regra(o);
    const c = await contato(o);
    const c2 = await contato(o);
    const primeiro = await run(o, r, { contact_id: c, holds_contact: true });
    await expect(run(o, r, { contact_id: c, holds_contact: true })).rejects.toMatchObject({ code: "23505" });
    await run(o, r, { contact_id: c2, holds_contact: true });
    await run(o, r2, { contact_id: c, holds_contact: true });
    await pool.query("update automation_rule_runs set status='success', next_eval_at=null, holds_contact=false where id=$1", [primeiro]);
    await run(o, r, { contact_id: c, holds_contact: true });
  });
});

describe("0743 — relógio e passos", () => {
  it("quem espera sem next_eval_at é recusado", async () => {
    const o = await org();
    const r = await regra(o);
    await expect(run(o, r, { status: "waiting", next_eval_at: null })).rejects.toMatchObject({ code: "23514" });
  });

  it("o passo é único por (run, posição, volta): reservar duas vezes falha", async () => {
    const o = await org();
    const r = await regra(o);
    const id = await run(o, r);
    const ins = () =>
      pool.query(
        "insert into automation_run_steps(organization_id,run_id,position,lap,action_type,status) values($1,$2,0,0,'send_whatsapp_message','started')",
        [o, id],
      );
    await ins();
    await expect(ins()).rejects.toMatchObject({ code: "23505" });
  });
});

describe("0743 — segurança", () => {
  it("anon e authenticated não executam o claim nem escrevem nas tabelas; service_role executa", async () => {
    const q = async (sqlText: string) => (await pool.query(sqlText)).rows[0].v as boolean;
    for (const papel of ["anon", "authenticated"]) {
      expect(await q(`select has_function_privilege('${papel}','public.fn_claim_due_automation_runs(int,int)','execute') v`)).toBe(false);
      for (const t of ["automation_rule_runs", "automation_run_steps"]) {
        for (const p of ["insert", "update", "delete"]) {
          expect(await q(`select has_table_privilege('${papel}','public.${t}','${p}') v`)).toBe(false);
        }
      }
    }
    expect(await q("select has_function_privilege('service_role','public.fn_claim_due_automation_runs(int,int)','execute') v")).toBe(true);
  });

  it("um membro de uma organização não enxerga as execuções nem os passos de outra", async () => {
    const outra = await org();
    const r = await regra(outra);
    const id = await run(outra, r);
    await pool.query(
      "insert into automation_run_steps(organization_id,run_id,position,lap,action_type,status) values($1,$2,0,0,'x','started')",
      [outra, id],
    );
    expect(countAs(GOV_ADMIN, `select count(*) from automation_rule_runs where organization_id='${outra}'`)).toBe(0);
    expect(countAs(GOV_ADMIN, `select count(*) from automation_run_steps where organization_id='${outra}'`)).toBe(0);
    // controle: o mesmo membro enxerga o que é da própria organização
    const meu = await regra(GOV_ORG);
    await run(GOV_ORG, meu);
    expect(countAs(GOV_ADMIN, `select count(*) from automation_rule_runs where organization_id='${GOV_ORG}'`)).toBeGreaterThan(0);
  });
});

describe("0743 — LGPD", () => {
  it("anonimizar o contato apaga o evento, o estado e o detalhe dos passos e cancela a execução viva", async () => {
    const o = await org();
    const r = await regra(o);
    const c = await contato(o);
    const viva = await run(o, r, { contact_id: c, holds_contact: true });
    await pool.query(
      `update automation_rule_runs set
         event_snapshot = '{"id":"e1","payload":{"body_preview":"meu cpf é 123"},"metadata":{"x":1}}',
         state = '{"resposta":"meu cpf é 123"}',
         actions_result = '[{"type":"send","status":"success","detail":{"texto":"oi Bia"}}]'
       where id = $1`,
      [viva],
    );
    await pool.query("update contacts set is_anonymized = true, anonymized_at = now() where id = $1", [c]);
    const { rows } = await pool.query("select * from automation_rule_runs where id = $1", [viva]);
    const x = rows[0];
    // O texto, não "123": a linha traz UUIDs aleatórios, e um deles pode conter "123".
    expect(JSON.stringify(x)).not.toContain("meu cpf");
    expect(JSON.stringify(x)).not.toContain("Bia");
    expect(x.status).toBe("cancelled");
    expect(x.cancel_reason).toBe("lgpd_anonimizado");
    expect(x.holds_contact).toBe(false);
    expect(x.actions_result[0]).toEqual({ type: "send", status: "success" }); // a prova de que rodou fica
    expect(x.event_snapshot.id).toBe("e1");
  });
});
