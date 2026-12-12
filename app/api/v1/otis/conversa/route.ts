/**
 * POST /api/v1/otis/conversa — a conversa de quem está logado com o Otis,
 * criada no primeiro clique. Idempotente por natureza (uma por usuário e
 * organização). Qualquer membro abre; escrever nela exige `agent` (a rota de
 * envio já recusa `viewer`).
 *
 * Organização e usuário vêm da sessão, nunca do corpo.
 */
import { randomUUID } from "node:crypto";

import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { logger } from "@/lib/logger";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function POST() {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const authz = await requireRole("viewer", { requestId, resource: "otis_conversa" });
  if (!authz.ok) return authz.response;

  const { data, error } = await createAdminClient().rpc("fn_otis_conversa", {
    p_org: authz.org.orgId,
    p_user: authz.user.id,
  });
  const linha = (data as Array<{ conversation_id: string; criada: boolean }> | null)?.[0];
  if (error || !linha) {
    logger.error("otis.conversa_nao_aberta", {
      requestId,
      organization_id: authz.org.orgId,
      code: error?.code,
    });
    return fail("internal_error", "Não foi possível abrir a conversa com o Otis.", 500, { requestId });
  }
  if (linha.criada) {
    void audit({
      action: "otis.conversa_criada",
      actorUserId: authz.user.id,
      organizationId: authz.org.orgId,
      resourceType: "conversation",
      resourceId: linha.conversation_id,
      requestId,
    });
  }
  return ok({ conversation_id: linha.conversation_id }, { requestId });
}
