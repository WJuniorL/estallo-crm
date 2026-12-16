/**
 * POST /api/v1/ai/roteiros/:id/publish — valida o rascunho, grava uma versão
 * imutável e liga o roteiro (manager+). Execuções em andamento seguem na versão
 * em que começaram.
 */
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";

import { audit } from "@/lib/audit";
import { ok, fail } from "@/lib/api/wrappers";
import { requireRole } from "@/lib/auth/require-role";
import { traduzir } from "@/lib/i18n/dicionario";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { moduloLigado } from "@/lib/instalacao/modulos";
import { roteiroSchema, validarParaPublicar } from "@/lib/roteiros/schema";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const UUID_RX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(_req: NextRequest, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;

  const requestId = randomUUID();
  const { id } = await ctx.params;
  if (!UUID_RX.test(id)) return fail("invalid_request", "id inválido.", 400, { requestId });

  const authz = await requireRole("manager", { requestId, resource: "service_scripts" });
  if (!authz.ok) return authz.response;
  const t = (texto: string) => traduzir(texto, authz.user.idioma);
  const orgId = authz.org.orgId;

  const admin = createAdminClient();
  if (!(await moduloLigado(admin, "fluxos_atendimento"))) {
    return fail("not_found", t("Recurso não encontrado."), 404, { requestId });
  }

  const { data: roteiro, error: leituraErr } = await admin
    .from("service_scripts")
    .select("id, draft")
    .eq("organization_id", orgId)
    .eq("id", id)
    .maybeSingle();
  if (leituraErr) return fail("internal_error", leituraErr.message, 500, { requestId });
  if (!roteiro) return fail("not_found", t("Roteiro não encontrado."), 404, { requestId });

  const definicao = roteiroSchema.safeParse(roteiro.draft);
  if (!definicao.success) {
    return fail("validation_failed", t("O rascunho do roteiro está inválido."), 422, {
      requestId,
      details: definicao.error.flatten(),
    });
  }

  // Para onde os OUTROS roteiros ativos encadeiam: publicar não pode fechar um ciclo A → B → A.
  const { data: ativos, error: ativosErr } = await admin
    .from("service_scripts")
    .select("id, name, active_version_id")
    .eq("organization_id", orgId)
    .eq("status", "active")
    .neq("id", id);
  if (ativosErr) return fail("internal_error", ativosErr.message, 500, { requestId });
  const versoes = (ativos ?? []).flatMap((r) => (r.active_version_id ? [r.active_version_id as string] : []));
  const definicoes = new Map<string, unknown>();
  if (versoes.length > 0) {
    const { data: vs, error: vsErr } = await admin
      .from("service_script_versions")
      .select("id, definition")
      .eq("organization_id", orgId)
      .in("id", versoes);
    if (vsErr) return fail("internal_error", vsErr.message, 500, { requestId });
    for (const v of vs ?? []) definicoes.set(v.id as string, v.definition);
  }
  const encadeamentos = new Map(
    (ativos ?? []).map((r) => {
      const def = roteiroSchema.safeParse(definicoes.get(r.active_version_id as string));
      const fim = def.success ? def.data.ao_finalizar : undefined;
      return [
        r.id as string,
        { nome: r.name as string, proximo: fim?.tipo === "proximo_fluxo" ? fim.fluxo : null },
      ] as const;
    }),
  );

  const erros = validarParaPublicar(definicao.data, { roteiroId: id, encadeamentos });
  if (erros.length > 0) {
    return fail("validation_failed", t("Roteiro reprovado na validação de publicação."), 422, {
      requestId,
      details: { errors: erros },
    });
  }

  const { data: versao, error: versaoErr } = await admin
    .from("service_script_versions")
    .insert({ organization_id: orgId, script_id: id, definition: definicao.data, created_by: authz.user.id })
    .select("id")
    .single();
  if (versaoErr || !versao) {
    return fail("internal_error", versaoErr?.message ?? "service_script_version_failed", 500, { requestId });
  }

  const { error: ligaErr } = await admin
    .from("service_scripts")
    .update({ active_version_id: versao.id, status: "active", updated_at: new Date().toISOString() })
    .eq("organization_id", orgId)
    .eq("id", id);
  if (ligaErr) return fail("internal_error", ligaErr.message, 500, { requestId });

  void audit({
    action: "roteiro.published",
    actorUserId: authz.user.id,
    organizationId: orgId,
    resourceType: "service_script",
    resourceId: id,
    requestId,
    metadata: { version_id: versao.id, passos: definicao.data.passos.length },
  });
  return ok({ id, version_id: versao.id, status: "active" }, { requestId });
}
