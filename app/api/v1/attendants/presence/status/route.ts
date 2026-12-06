/**
 * /api/v1/attendants/presence/status — a presença global (online/ausente/offline).
 *
 * GET: a presença de toda a equipe da organização ativa, `[{ user_id, status }]`.
 *      É o leitor de todos os módulos (topo, Inbox, leads, dashboard); o status
 *      sai de `statusDePresenca`, a mesma regra que o motor de automações usa.
 * PUT: muda a presença. `{ status, motivo, user_id? }`. Sem `user_id` é a
 *      própria pessoa; com `user_id` de outra pessoa, só manager+.
 *
 * Quem escreve é `fn_presenca_definir` (o escritor único — regras de "entrada"
 * e "ausente só a partir de online" moram lá). org_id vem da sessão, nunca do corpo.
 */
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { z } from "zod";

import { ok, fail } from "@/lib/api/wrappers";
import { ApiError } from "@/lib/api/types";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { roleAtLeast } from "@/lib/auth/types";
import { STATUS_DE_PRESENCA, statusDePresenca } from "@/lib/atendimento/presenca";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { validateRequest } from "@/lib/schemas";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const presencaStatusSchema = z.strictObject({
  status: z.enum(STATUS_DE_PRESENCA),
  motivo: z.enum(["entrada", "login", "inatividade", "manual", "logout"]),
  user_id: z.string().uuid().optional(),
});

export async function GET(_req: NextRequest): Promise<Response> {
  const requestId = randomUUID();
  const authz = await requireRole("viewer", { requestId, resource: "attendant_availability" });
  if (!authz.ok) return authz.response;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("attendant_availability")
    .select("user_id, presence_status, last_heartbeat_at, presence_changed_at")
    .eq("organization_id", authz.org.orgId);
  if (error) return fail("internal_error", error.message, 500, { requestId });

  const agora = new Date();
  return ok(
    (data ?? []).map((r) => ({ user_id: r.user_id, status: statusDePresenca(r, agora) })),
    { requestId },
  );
}

export async function PUT(req: NextRequest): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;

  const requestId = randomUUID();
  const authz = await requireRole("agent", { requestId, resource: "attendant_availability" });
  if (!authz.ok) return authz.response;
  const { user: authUser, org: activeOrg } = authz;

  let input: z.infer<typeof presencaStatusSchema>;
  try {
    input = await validateRequest(presencaStatusSchema, req);
  } catch (err) {
    if (err instanceof ApiError) {
      return fail(err.code, err.message, err.status, {
        details: err.details as Record<string, unknown> | undefined,
        requestId,
      });
    }
    throw err;
  }

  const alvoUserId = input.user_id ?? authUser.id;
  const isSelf = alvoUserId === authUser.id;
  if (!isSelf && !roleAtLeast(activeOrg.role, "manager")) {
    return fail("forbidden_role", "Só o próprio usuário ou um gestor muda esta presença.", 403, {
      requestId,
    });
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_presenca_definir", {
    p_org: activeOrg.orgId,
    p_user: alvoUserId,
    p_status: input.status,
    p_reason: isSelf ? input.motivo : "gestor",
  });
  if (error) {
    if (error.code === "42501") {
      return fail("forbidden_role", "Presença não pode ser alterada para este usuário.", 403, {
        requestId,
      });
    }
    return fail("internal_error", error.message, 500, { requestId });
  }

  const resultado = data as { status: string; changed: boolean };
  if (resultado.changed) {
    void audit({
      action: "attendant.presence_changed",
      actorUserId: authUser.id,
      organizationId: activeOrg.orgId,
      resourceType: "attendant_availability",
      resourceId: alvoUserId,
      requestId,
      metadata: { status: resultado.status, motivo: input.motivo, changed_by_self: isSelf },
    });
  }

  return ok({ user_id: alvoUserId, ...resultado }, { requestId });
}
