import { requireSupportWrite } from "@/lib/impersonate/support";
/**
 * GET — as categorias que esta pessoa recebe por e-mail, e se a instalação
 *       consegue enviar e-mail.
 * PUT — grava a escolha (`user_organizations.avisos_por_email`, migration 0724).
 *
 * Service role porque a RLS de `user_organizations` não deixa o membro editar a
 * própria linha (ela também guarda o papel). Organização e usuário saem da
 * sessão, nunca do corpo, e só a coluna de avisos é escrita.
 */
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { z } from "zod";

import { ok, fail } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { emailConfigurado } from "@/lib/email/roteador";
import { traduzir } from "@/lib/i18n/dicionario";
import { CATEGORIAS_DE_EMAIL } from "@/lib/notifications/prefs";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const corpo = z.object({ categorias: z.array(z.enum(CATEGORIAS_DE_EMAIL)).max(CATEGORIAS_DE_EMAIL.length) });

export async function GET(): Promise<Response> {
  const requestId = randomUUID();
  const authz = await requireRole("viewer", { requestId, resource: "user_organizations" });
  if (!authz.ok) return authz.response;
  const { data, error } = await createAdminClient()
    .from("user_organizations")
    .select("avisos_por_email")
    .eq("organization_id", authz.org.orgId)
    .eq("user_id", authz.user.id)
    .is("revoked_at", null)
    .maybeSingle();
  if (error) return fail("internal_error", error.message, 500, { requestId });
  return ok(
    {
      categorias: (data as { avisos_por_email?: string[] } | null)?.avisos_por_email ?? [],
      disponivel: await emailConfigurado(),
    },
    { requestId },
  );
}

export async function PUT(req: NextRequest): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;

  const requestId = randomUUID();
  const authz = await requireRole("viewer", { requestId, resource: "user_organizations" });
  if (!authz.ok) return authz.response;
  const t = (texto: string) => traduzir(texto, authz.user.idioma);

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return fail("invalid_request", t("Body JSON inválido."), 400, { requestId });
  }
  const parsed = corpo.safeParse(raw);
  if (!parsed.success) {
    return fail("validation_failed", t("Campos inválidos."), 422, { requestId, details: parsed.error.flatten() });
  }
  const categorias = [...new Set(parsed.data.categorias)];

  const { error } = await createAdminClient()
    .from("user_organizations")
    .update({ avisos_por_email: categorias })
    .eq("organization_id", authz.org.orgId)
    .eq("user_id", authz.user.id)
    .is("revoked_at", null);
  if (error) return fail("internal_error", error.message, 500, { requestId });

  void audit({
    action: "notification_prefs.changed",
    actorUserId: authz.user.id,
    organizationId: authz.org.orgId,
    resourceType: "user_organization",
    requestId,
    metadata: { channel: "email", categorias },
  });

  return ok({ categorias }, { requestId });
}
