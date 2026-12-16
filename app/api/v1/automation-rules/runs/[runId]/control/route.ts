import { requireSupportWrite } from "@/lib/impersonate/support";
/**
 * POST /api/v1/automation-rules/runs/[runId]/control — a equipe mexe numa
 * execução que está esperando: pausar, retomar, cancelar, pular a espera ou
 * adiar. Só as execuções VIVAS da própria organização; o resto é 409.
 *
 * A escrita é do servidor (service role): `authenticated` não tem INSERT/UPDATE
 * em `automation_rule_runs` desde a 0743. Por isso toda consulta filtra
 * `organization_id` do papel resolvido — nunca do body.
 */
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { z } from "zod";

import { ok, fail } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { traduzir } from "@/lib/i18n/dicionario";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

interface RouteCtx {
  params: Promise<{ runId: string }>;
}

const bodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("pause") }),
  z.object({ action: z.literal("resume") }),
  z.object({ action: z.literal("cancel") }),
  z.object({ action: z.literal("skip_wait") }),
  z.object({ action: z.literal("postpone"), minutes: z.number().int().min(1).max(525600) }),
]);

const ESPERANDO = ["waiting", "waiting_reply"];

export async function POST(req: NextRequest, ctx: RouteCtx): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;

  const requestId = randomUUID();
  const { runId } = await ctx.params;
  const authz = await requireRole("manager", { requestId, resource: "automation_rules" });
  if (!authz.ok) return authz.response;
  const t = (texto: string) => traduzir(texto, authz.user.idioma);
  const { user, org } = authz;

  const parsed = bodySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return fail("invalid_request", t("Dados inválidos."), 400, { requestId, details: parsed.error.flatten() });
  }
  const cmd = parsed.data;

  const admin = createAdminClient();
  const { data: run, error } = await admin
    .from("automation_rule_runs")
    .select("id, status, next_eval_at, state, rule_id")
    .eq("id", runId)
    .eq("organization_id", org.orgId)
    .maybeSingle();
  if (error) return fail("internal_error", error.message, 500, { requestId });
  if (!run) return fail("not_found", t("Execução não encontrada."), 404, { requestId });

  const agora = new Date();
  const state = (run.state ?? {}) as Record<string, unknown>;
  let permitidos: string[];
  let patch: Record<string, unknown>;

  switch (cmd.action) {
    case "pause": {
      permitidos = ESPERANDO;
      const restante = run.next_eval_at ? Math.max(0, new Date(run.next_eval_at).getTime() - agora.getTime()) : 0;
      patch = {
        status: "paused",
        next_eval_at: null,
        state: { ...state, pausado: { de: run.status, restante_ms: restante } },
      };
      break;
    }
    case "resume": {
      permitidos = ["paused"];
      const pausado = (state.pausado ?? {}) as { de?: string; restante_ms?: number };
      const { pausado: _p, ...resto } = state;
      patch = {
        status: pausado.de === "waiting_reply" ? "waiting_reply" : "waiting",
        next_eval_at: new Date(agora.getTime() + (pausado.restante_ms ?? 0)).toISOString(),
        state: resto,
      };
      break;
    }
    case "cancel":
      permitidos = [...ESPERANDO, "paused", "running"];
      patch = {
        status: "cancelled",
        cancel_reason: "cancelado_pela_equipe",
        next_eval_at: null,
        claimed_until: null,
        holds_contact: false,
        completed_at: agora.toISOString(),
      };
      break;
    case "skip_wait":
      permitidos = ESPERANDO;
      patch = { next_eval_at: agora.toISOString() };
      break;
    case "postpone":
      permitidos = ESPERANDO;
      patch = {
        next_eval_at: new Date(
          Math.max(agora.getTime(), run.next_eval_at ? new Date(run.next_eval_at).getTime() : 0) + cmd.minutes * 60_000,
        ).toISOString(),
      };
      break;
  }

  if (!permitidos.includes(run.status as string)) {
    return fail("conflict", t("Esta execução não está num estado em que isso possa ser feito."), 409, { requestId });
  }

  // A condição de estado vai no UPDATE: se o worker mexeu entre a leitura e a escrita, não escreve.
  const { data: updated, error: updErr } = await admin
    .from("automation_rule_runs")
    .update({ ...patch, updated_at: agora.toISOString() })
    .eq("id", runId)
    .eq("organization_id", org.orgId)
    .eq("status", run.status as string)
    .select("id, status, next_eval_at")
    .maybeSingle();
  if (updErr) return fail("internal_error", updErr.message, 500, { requestId });
  if (!updated) {
    return fail("conflict", t("A execução mudou enquanto você mexia nela. Atualize a lista e tente de novo."), 409, { requestId });
  }

  void audit({
    action: "automation.run_controlled",
    actorUserId: user.id,
    organizationId: org.orgId,
    resourceType: "automation_rule_run",
    resourceId: runId,
    requestId,
    metadata: { rule_id: run.rule_id, command: cmd.action },
  });
  return ok(updated, { requestId });
}
