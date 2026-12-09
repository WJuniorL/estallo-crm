import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { z } from "zod";

import { audit } from "@/lib/audit";
import { fail, ok } from "@/lib/api/wrappers";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { requireRole } from "@/lib/auth/require-role";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

/** Vazio volta a `null`: a tela então mostra o número, como antes de nomear. */
const nomeSchema = z
  .object({
    display_name: z
      .string()
      .trim()
      .max(80)
      .nullable()
      .transform((v) => (v ? v : null)),
  })
  .strict();

/**
 * PATCH /api/v1/channel-sessions/:id/name — o nome que a equipe dá à conexão
 * ("Comercial", "Suporte"). Só administradores, a mesma régua da RLS
 * `channel_sessions_tenant_write`. Admin client com `organization_id` da sessão,
 * nunca do body.
 */
export async function PATCH(req: NextRequest, { params }: Context): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const auth = await requireRole("admin", { requestId, resource: "channel_sessions", allowPlatformAdmin: true });
  if (!auth.ok) return auth.response;
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return fail("validation_failed", "Canal inválido.", 422, { requestId });
  const parsed = nomeSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return fail("validation_failed", "O nome da conexão pode ter até 80 caracteres.", 422, { requestId });
  }

  const { data, error } = await createAdminClient()
    .from("channel_sessions")
    .update({ display_name: parsed.data.display_name })
    .eq("organization_id", auth.org.orgId)
    .eq("id", id)
    .is("archived_at", null)
    .select("id, display_name")
    .maybeSingle();
  if (error) return fail("internal_error", "Não foi possível salvar o nome da conexão.", 500, { requestId });
  if (!data) return fail("not_found", "Canal não encontrado.", 404, { requestId });

  void audit({
    action: "channel.renamed",
    actorUserId: auth.user.id,
    organizationId: auth.org.orgId,
    resourceType: "channel_session",
    resourceId: id,
    requestId,
    metadata: { display_name: data.display_name },
  });
  return ok(data, { requestId });
}
