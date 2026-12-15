/**
 * GET /api/v1/automation-rules/runs?limit=50 — histórico de execuções da ORG
 * inteira (cross-rule), desc. Usado pela aba Atividade (timeline global).
 */
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";

import { ok, fail } from "@/lib/api/wrappers";
import { requireRole } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;

export async function GET(req: NextRequest): Promise<Response> {
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "automation_rules" });
  if (!authz.ok) return authz.response;
  const { org: activeOrg } = authz;

  const rawLimit = Number(req.nextUrl.searchParams.get("limit"));
  const limit = Math.min(Number.isFinite(rawLimit) && rawLimit > 0 ? rawLimit : DEFAULT_LIMIT, MAX_LIMIT);

  const status = req.nextUrl.searchParams.get("status");
  const ruleId = req.nextUrl.searchParams.get("rule_id");

  const supabase = await createClient();
  let consulta = supabase
    .from("automation_rule_runs")
    // Sem `event_snapshot`/`actions_snapshot`/`state`: o evento guarda o corpo da mensagem do cliente e a lista não precisa dele.
    .select(
      "id, rule_id, event_id, status, actions_result, error, created_at, updated_at, contact_id, lead_id, cursor, next_eval_at, outcome, cancel_reason, source, mode, automation_rules(name)",
    )
    .eq("organization_id", activeOrg.orgId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (status && /^[a-z_]{1,20}$/.test(status)) consulta = consulta.eq("status", status);
  if (ruleId && /^[0-9a-f-]{36}$/i.test(ruleId)) consulta = consulta.eq("rule_id", ruleId);
  const { data, error } = await consulta;
  if (error) return fail("internal_error", error.message, 500, { requestId });

  return ok(data ?? [], { requestId });
}
