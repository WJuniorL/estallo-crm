// O envio adiado (janela de disparo, pessoa no comando) volta num job NOVO, nascido do cron com
// `reschedule_of`. Medido em produção: a mensagem saía, a conclusão não achava a tentativa
// (`execution_attempt_not_linked`) e a inscrição morria — os passos seguintes nunca saíam.
import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { PgExecutionJournal } from "@/lib/followup/execution-journal-pg";
import { createPgAdminClient } from "@/lib/followup/turn-bridge";
import type * as ContractModule from "@/lib/followup/execution-contract";

vi.mock("@/lib/followup/execution-contract", async (original) => {
  const m = await original<typeof ContractModule>();
  return {
    ...m,
    executionContractProblem: (...a: Parameters<typeof m.executionContractProblem>) => {
      const p = m.executionContractProblem(...a);
      return p === "execution_contract_unavailable" ? null : p;
    },
  };
});

import { criarOrigemDeFollowup } from "./followup-service-origin";
import { GOV_ORG, seedGov } from "./gov-helpers";

if (!process.env.TEST_DB_CONTAINER) throw new Error("Rode com pnpm test:db");
const pool = new pg.Pool({
  connectionString: `postgresql://postgres:postgres@127.0.0.1:${Number(process.env.TEST_DB_PORT ?? 54329)}/postgres`,
});
const journal = new PgExecutionJournal(pool);
const adapter = createPgAdminClient(pool);
beforeAll(() => seedGov());
afterAll(() => pool.end());

async function fixture() {
  const [contact, version, flow, run] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
  await pool.query(
    "insert into contacts(id,organization_id,name,display_name) values($1,$2,'Ana','Ana')",
    [contact, GOV_ORG],
  );
  const origin = await criarOrigemDeFollowup(pool, GOV_ORG, contact);
  const graph = {
    execution_contract: 1,
    nodes: [
      { id: "task", type: "action", label: "N", position: { x: 0, y: 0 }, config: { mode: "text", body: "Olá" } },
      { id: "end", type: "end", label: "Fim", position: { x: 0, y: 100 }, config: { outcome: "exhausted" } },
    ],
    edges: [{ id: "next", source: "task", target: "end", condition: { type: "always" } }],
  };
  await pool.query("insert into followup_flow_versions(id,organization_id,graph) values($1,$2,$3)", [version, GOV_ORG, graph]);
  await pool.query(
    "insert into followup_flow_pointers(id,organization_id,name,status,active_version_id) values($1,$2,$4,'active',$3)",
    [flow, GOV_ORG, version, `Adiado ${run}`],
  );
  await pool.query(
    `insert into followup_enrollments
     (id,organization_id,pointer_id,version_id,contact_id,conversation_id,service_boundary,execution_contract,current_node_id,status,next_eval_at,claimed_until)
     values($1,$2,$3,$4,$5,$6,$7,1,'task','active',now()-interval '1 second',now()+interval '2 minutes')`,
    [run, GOV_ORG, flow, version, contact, origin.conversation_id, origin],
  );
  await pool.query(
    "insert into followup_enrollment_events(organization_id,enrollment_id,node_id,event_type,payload,idempotency_key) values($1,$2,'task','turn_enqueued','{}','task:0')",
    [GOV_ORG, run],
  );
  const scope = async () => (await adapter.loadEnrollmentById(GOV_ORG, run))!;
  const mkJob = async (rescheduleOf?: string) => {
    const id = randomUUID();
    // Um job rodando por contato: o anterior já saiu da fila quando o sucessor roda.
    await pool.query("update job_queue set status='done' where organization_id=$1 and contact_id=$2", [GOV_ORG, contact]);
    await pool.query(
      "insert into job_queue(id,organization_id,contact_id,kind,payload,status) values($1,$2,$3,'followup_turn',$4,'running')",
      [
        id,
        GOV_ORG,
        contact,
        {
          followup_enrollment_id: run,
          node_id: "task",
          source_step_key: "task:0",
          ...(rescheduleOf ? { reschedule_of: rescheduleOf } : {}),
        },
      ],
    );
    return id;
  };
  const begin = async () => {
    const r = await journal.begin(await scope(), { contact_id: contact, source: "synthetic", purpose: "send_message" });
    if (r.kind !== "ready") throw new Error("expected_ready");
    return r.handle;
  };
  return { scope, mkJob, begin };
}

const amanha = () => new Date(Date.now() + 86_400_000);
const adiar = async (f: Awaited<ReturnType<typeof fixture>>, job: string) =>
  journal.deferSend(await f.scope(), job, amanha(), amanha(), "followup_send_window");

describe("envio adiado volta num job novo", () => {
  it("o sucessor (e o sucessor do sucessor) pertence à mesma tentativa", async () => {
    const f = await fixture();
    const handle = await f.begin();
    const primeiro = await f.mkJob();
    await journal.attachJob(await f.scope(), handle, primeiro);
    await adiar(f, primeiro);

    const segundo = await f.mkJob(primeiro);
    await expect(adiar(f, segundo)).resolves.toEqual({ reused: false });
    const terceiro = await f.mkJob(segundo);
    await expect(adiar(f, terceiro)).resolves.toEqual({ reused: false });
  });

  it("job que não sucede ninguém da tentativa segue recusado (envio nunca em dobro)", async () => {
    const f = await fixture();
    const handle = await f.begin();
    await journal.attachJob(await f.scope(), handle, await f.mkJob());

    for (const estranho of [await f.mkJob(), await f.mkJob(randomUUID())]) {
      await expect(adiar(f, estranho)).rejects.toMatchObject({ code: "execution_attempt_not_linked" });
    }
  });
});
