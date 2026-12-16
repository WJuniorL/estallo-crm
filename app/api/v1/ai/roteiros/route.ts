/**
 * GET  /api/v1/ai/roteiros — roteiros de atendimento da organização (qualquer membro).
 * POST /api/v1/ai/roteiros — cria um rascunho vazio (manager+).
 *
 * Módulo opcional da instalação: desligado, 404 (a porta não existe).
 */
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";

import { audit } from "@/lib/audit";
import { ok, fail } from "@/lib/api/wrappers";
import { requireRole } from "@/lib/auth/require-role";
import { traduzir } from "@/lib/i18n/dicionario";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { moduloLigado } from "@/lib/instalacao/modulos";
import { criarRoteiroSchema } from "@/lib/roteiros/api-schemas";
import { ROTEIRO_VAZIO } from "@/lib/roteiros/schema";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const COLUNAS = "id, name, status, active_version_id, updated_at";

export async function GET(): Promise<Response> {
  const requestId = randomUUID();
  const authz = await requireRole("viewer", { requestId, resource: "service_scripts" });
  if (!authz.ok) return authz.response;
  const t = (texto: string) => traduzir(texto, authz.user.idioma);
  if (!(await moduloLigado(createAdminClient(), "fluxos_atendimento"))) {
    return fail("not_found", t("Recurso não encontrado."), 404, { requestId });
  }
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("service_scripts")
    .select(COLUNAS)
    .eq("organization_id", authz.org.orgId)
    .order("updated_at", { ascending: false });
  if (error) return fail("internal_error", error.message, 500, { requestId });
  return ok(data ?? [], { requestId });
}

export async function POST(req: NextRequest): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;

  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "service_scripts" });
  if (!authz.ok) return authz.response;
  const t = (texto: string) => traduzir(texto, authz.user.idioma);
  if (!(await moduloLigado(createAdminClient(), "fluxos_atendimento"))) {
    return fail("not_found", t("Recurso não encontrado."), 404, { requestId });
  }

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return fail("invalid_request", t("Body JSON inválido."), 400, { requestId });
  }
  const parsed = criarRoteiroSchema.safeParse(raw);
  if (!parsed.success) {
    return fail("validation_failed", t("Campos inválidos."), 422, { requestId, details: parsed.error.flatten() });
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("service_scripts")
    .insert({ organization_id: authz.org.orgId, name: parsed.data.name, draft: ROTEIRO_VAZIO })
    .select(COLUNAS)
    .single();
  if (error || !data) {
    if (error?.code === "23505") {
      return fail("conflict", t("Já existe um roteiro com este nome."), 409, { requestId });
    }
    return fail("internal_error", error?.message ?? "service_script_insert_failed", 500, { requestId });
  }

  void audit({
    action: "roteiro.created",
    actorUserId: authz.user.id,
    organizationId: authz.org.orgId,
    resourceType: "service_script",
    resourceId: data.id,
    requestId,
    metadata: { name: parsed.data.name },
  });
  return ok(data, { requestId, status: 201 });
}
