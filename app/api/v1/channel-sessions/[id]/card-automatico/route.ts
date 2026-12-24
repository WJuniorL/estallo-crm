import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { z } from "zod";

import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { mfaEmDivida } from "@/lib/auth/server";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { salvarCardAutomatico } from "@/lib/leads/card-automatico";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

/** Liga ou desliga, por número, o card que nasce sozinho no primeiro contato. */
export async function PATCH(req: NextRequest, { params }: Context): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  // Mesma régua da tela que mostra o interruptor (Configurações › Atendimento).
  const auth = await requireRole("manager", { requestId, resource: "settings_routing", allowPlatformAdmin: true });
  if (!auth.ok) return auth.response;
  if (await mfaEmDivida())
    return fail("mfa_required", "Confirme a verificação em duas etapas.", 403, { requestId });
  const { id } = await params;
  if (!z.uuid().safeParse(id).success)
    return fail("validation_failed", "Canal inválido.", 422, { requestId });
  const parsed = z.object({ ligado: z.boolean() }).safeParse(await req.json().catch(() => null));
  if (!parsed.success)
    return fail("validation_failed", "Informe se o card deve nascer sozinho neste número.", 422, { requestId });

  let salvo: boolean | null;
  try {
    // Service role: a organização vem da sessão e filtra as duas consultas.
    salvo = await salvarCardAutomatico(createAdminClient(), auth.org.orgId, id, parsed.data.ligado);
  } catch {
    return fail("internal_error", "Não foi possível salvar. Tente novamente.", 500, { requestId });
  }
  if (salvo === null) return fail("not_found", "Canal não encontrado.", 404, { requestId });
  void audit({
    action: "channel.auto_card_updated",
    actorUserId: auth.user.id,
    organizationId: auth.org.orgId,
    resourceType: "channel_session",
    resourceId: id,
    requestId,
    metadata: { ligado: salvo },
  });
  return ok({ card_automatico: salvo }, { requestId });
}
