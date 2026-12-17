/** GET/PATCH/DELETE /api/v1/departments/[id] — só administrador (spec 23). */
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { z } from "zod";

import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { traduzir } from "@/lib/i18n/dicionario";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { avisarItensForaDoAlcance, idsForaDaOrganizacao } from "@/lib/permissoes/api";
import { permissoesSchema, lerPermissoes } from "@/lib/permissoes/schema";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
const COLUNAS = "id, name, permissions, created_at, updated_at";

async function abrir(ctx: Ctx) {
  const requestId = randomUUID();
  const authz = await requireRole("admin", { requestId, resource: "departments" });
  if (!authz.ok) return authz;
  const { id } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success) return { ok: false as const, response: fail("not_found", "Departamento não encontrado.", 404, { requestId }) };
  const db = await createClient();
  const { data, error } = await db.from("departments").select(COLUNAS).eq("organization_id", authz.org.orgId).eq("id", id).maybeSingle();
  if (error) return { ok: false as const, response: fail("internal_error", "Não foi possível ler o departamento.", 500, { requestId }) };
  if (!data) return { ok: false as const, response: fail("not_found", traduzir("Departamento não encontrado.", authz.user.idioma), 404, { requestId }) };
  return { ok: true as const, requestId, authz, db, id, atual: data, t: (s: string) => traduzir(s, authz.user.idioma) };
}

async function membros(db: Awaited<ReturnType<typeof createClient>>, orgId: string, id: string) {
  const { data, error } = await db.from("user_organizations").select("user_id").eq("organization_id", orgId).eq("department_id", id).is("revoked_at", null);
  if (error) throw error;
  return (data ?? []).map((m) => m.user_id);
}

export async function GET(_req: NextRequest, ctx: Ctx): Promise<Response> {
  const a = await abrir(ctx);
  if (!a.ok) return a.response;
  return ok({ ...a.atual, member_ids: await membros(a.db, a.authz.org.orgId, a.id) }, { requestId: a.requestId });
}

export async function PATCH(req: NextRequest, ctx: Ctx): Promise<Response> {
  const denied = await requireSupportWrite();
  if (denied) return denied;
  const a = await abrir(ctx);
  if (!a.ok) return a.response;
  const { requestId, authz, db, id, t } = a;
  const orgId = authz.org.orgId;
  const parsed = z
    .object({ name: z.string().trim().min(1).max(80), permissions: permissoesSchema })
    .partial()
    .strict()
    .refine((d) => Object.keys(d).length > 0)
    .safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail("validation_error", t("Confira o nome e as permissões."), 422, { requestId, details: parsed.error.flatten() });
  if (parsed.data.permissions) {
    const fora = await idsForaDaOrganizacao(db, orgId, parsed.data.permissions, lerPermissoes(a.atual.permissions));
    if (fora) return fail("validation_error", t(fora === "canais" ? "Um dos canais não é desta empresa." : "Um dos funis não é desta empresa."), 422, { requestId });
  }
  const { data, error } = await db
    .from("departments")
    .update({ ...parsed.data, updated_at: new Date().toISOString() })
    .eq("organization_id", orgId)
    .eq("id", id)
    .select(COLUNAS)
    .maybeSingle();
  if (error?.code === "23505") return fail("conflict", t("Já existe um departamento com esse nome."), 409, { requestId });
  if (error || !data) return fail("internal_error", t("Não foi possível salvar o departamento."), 500, { requestId });
  void audit({
    action: "department.updated",
    organizationId: orgId,
    actorUserId: authz.user.id,
    resourceType: "department",
    resourceId: id,
    requestId,
    metadata: { antes: { name: a.atual.name, permissions: a.atual.permissions }, depois: parsed.data },
  });
  const fora = parsed.data.permissions ? await avisarItensForaDoAlcance(orgId, await membros(db, orgId, id)) : [];
  return ok({ ...data, itens_fora_do_alcance: fora }, { requestId });
}

export async function DELETE(_req: NextRequest, ctx: Ctx): Promise<Response> {
  const denied = await requireSupportWrite();
  if (denied) return denied;
  const a = await abrir(ctx);
  if (!a.ok) return a.response;
  const { requestId, authz, db, id, t } = a;
  const orgId = authz.org.orgId;
  // Departamento com gente não some: excluir devolveria todos ao padrão, que pode ser MAIS acesso.
  const pessoas = await membros(db, orgId, id);
  if (pessoas.length > 0)
    return fail("department_not_empty", t("Mova as pessoas deste departamento antes de excluí-lo."), 409, { requestId, details: { members_count: pessoas.length } });
  const { error } = await db.from("departments").delete().eq("organization_id", orgId).eq("id", id);
  // 23503: alguém entrou no departamento entre a conferência e a exclusão (a FK confere no banco).
  if (error?.code === "23503") return fail("department_not_empty", t("Mova as pessoas deste departamento antes de excluí-lo."), 409, { requestId });
  if (error) return fail("internal_error", t("Não foi possível excluir o departamento."), 500, { requestId });
  void audit({
    action: "department.deleted",
    organizationId: orgId,
    actorUserId: authz.user.id,
    resourceType: "department",
    resourceId: id,
    requestId,
    metadata: { name: a.atual.name },
  });
  return ok({ id }, { requestId });
}
