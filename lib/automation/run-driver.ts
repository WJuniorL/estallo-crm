/**
 * Cola o executor durável ao mundo real: contexto hidratado, fuso, guardas e o
 * fechamento da regra (contador + auditoria). Usado pelo motor (primeira
 * passada, inline) e pelo worker (retomadas).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ServiceBoundary } from "@/lib/atendimento/fronteira";
import { getAction } from "@/lib/automation/actions";
import { advanceRun, type RunRow, type RunStatus } from "@/lib/automation/run-executor";
import { createRunStore } from "@/lib/automation/run-store";
import { audit } from "@/lib/audit";
import type { EventRow } from "@/lib/event-log/dispatcher";
import { acoesQueFechamLaco } from "@/lib/schemas/webhooks";

export type Hidratar = (admin: SupabaseClient, row: EventRow) => Promise<Record<string, unknown>>;

const PARADO: ReadonlySet<RunStatus> = new Set(["waiting", "waiting_reply", "paused", "running"]);

export async function conduzirRun(
  admin: SupabaseClient,
  run: RunRow,
  hidratar: Hidratar,
  serviceBoundaries: Map<string, Promise<ServiceBoundary>> = new Map(),
): Promise<RunStatus> {
  const org = run.organization_id;
  const [{ data: regra }, { data: organizacao }, context] = await Promise.all([
    admin.from("automation_rules").select("name").eq("id", run.rule_id).eq("organization_id", org).maybeSingle(),
    admin.from("organizations").select("timezone").eq("id", org).maybeSingle(),
    hidratar(admin, run.event_snapshot),
  ]);
  const event = run.event_snapshot;
  const status = await advanceRun(run, {
    store: createRunStore(admin, org),
    getAction,
    context,
    ctxBase: {
      admin,
      serviceBoundaries,
      organizationId: org,
      ruleId: run.rule_id,
      ruleName: (regra?.name as string | undefined) ?? "Regra",
      event,
      requestId: event.id,
    },
    vetada: (a) => (acoesQueFechamLaco(event.event_type, [a]).length ? "acao_fecharia_laco" : null),
    fuso: (organizacao?.timezone as string | undefined) || "America/Sao_Paulo",
    now: () => new Date(),
  });

  if (!PARADO.has(status)) {
    // Fechou: contador informativo da regra (read-modify-write, como no motor sem espera).
    const { data: cur } = await admin
      .from("automation_rules")
      .select("run_count")
      .eq("id", run.rule_id)
      .eq("organization_id", org)
      .maybeSingle();
    await admin
      .from("automation_rules")
      .update({ last_run_at: new Date().toISOString(), run_count: (cur?.run_count ?? 0) + 1 })
      .eq("id", run.rule_id)
      .eq("organization_id", org);
    if (status !== "success") {
      void audit({
        action: "automation.rule_executed",
        organizationId: org,
        resourceType: "automation_rule_run",
        resourceId: run.id,
        metadata: { rule_id: run.rule_id, status, event_type: event.event_type },
      });
    }
  }
  return status;
}
