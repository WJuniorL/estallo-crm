/**
 * GET/PATCH /api/v1/team/[user_id]/permissions — departamento e ajustes de uma pessoa (spec 23). Só administrador.
 *
 * PATCH: `department_id` (uuid | null) e `overrides` (objeto | null). `overrides: null` restaura tudo do departamento;
 * restaurar um campo é enviar os ajustes sem ele. O GET devolve o valor efetivo e a origem de cada campo.
 */
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { z } from "zod";

import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import type { Role } from "@/lib/auth/types";
import { traduzir } from "@/lib/i18n/dicionario";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { avisarItensForaDoAlcance, idsForaDaOrganizacao } from "@/lib/permissoes/api";
import { calcularPermissao, origemDosCampos } from "@/lib/permissoes/efetiva";
import { lerPermissoes, permissoesSchema } from "@/lib/permissoes/schema";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ user_id: string }> };

async function ler(db: Awaited<ReturnType<typeof createClient>>, orgId: string, userId: string) {
  const { data: m, error } = await db
    .from("user_organizations")
    .select("id, role, department_id, permission_overrides")
    .eq("organization_id", orgId)
    .eq("user_id", userId)
    .is("revoked_at", null)
    .maybeSingle();
  if (error) throw error;
  if (!m) return null;
  const { data: dep, error: depErr } = m.department_id
    ? await db.from("departments").select("id, name, permissions").eq("organization_id", orgId).eq("id", m.department_id).maybeSingle()
    : { data: null, error: null };
  if (depErr) throw depErr;
  const { data: org } = await db.from("organizations").select("settings").eq("id", orgId).maybeSingle();
  const modo = (org?.settings as { visibility_mode?: string } | null)?.visibility_mode ?? null;
  const departamento = dep ? lerPermissoes(dep.permissions) : null;
  const ajuste = lerPermissoes(m.permission_overrides);
  return {
    membership_id: m.id,
    role: m.role as Role,
    department: dep ? { id: dep.id, name: dep.name } : null,
    department_permissions: departamento,
    overrides: ajuste,
    effective: calcularPermissao({ papel: m.role as Role, departamento, ajuste, modo }),
    origin: origemDosCampos(departamento, ajuste),
  };
}

async function abrir(ctx: Ctx) {
  const requestId = randomUUID();
  const authz = await requireRole("admin", { requestId, resource: "team" });
  if (!authz.ok) return authz;
  const { user_id } = await ctx.params;
  const t = (s: string) => traduzir(s, authz.user.idioma);
  if (!z.string().uuid().safeParse(user_id).success) return { ok: false as const, response: fail("not_found", t("Membro ativo não encontrado."), 404, { requestId }) };
  const db = await createClient();
  const atual = await ler(db, authz.org.orgId, user_id);
  if (!atual) return { ok: false as const, response: fail("not_found", t("Membro ativo não encontrado."), 404, { requestId }) };
  return { ok: true as const, requestId, authz, db, userId: user_id, atual, t };
}

export async function GET(_req: NextRequest, ctx: Ctx): Promise<Response> {
  const a = await abrir(ctx);
  if (!a.ok) return a.response;
  return ok(a.atual, { requestId: a.requestId });
}

export async function PATCH(req: NextRequest, ctx: Ctx): Promise<Response> {
  const denied = await requireSupportWrite();
  if (denied) return denied;
  const a = await abrir(ctx);
  if (!a.ok) return a.response;
  const { requestId, authz, db, userId, atual, t } = a;
  const orgId = authz.org.orgId;
  const parsed = z
    .object({ department_id: z.string().uuid().nullable(), overrides: permissoesSchema.nullable() })
    .partial()
    .strict()
    .safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail("validation_error", t("Confira as permissões."), 422, { requestId, details: parsed.error.flatten() });
  const mudanca: { department_id?: string | null; permission_overrides?: unknown } = {};
  if (parsed.data.department_id !== undefined) {
    if (parsed.data.department_id !== null) {
      const { data: dep } = await db.from("departments").select("id").eq("organization_id", orgId).eq("id", parsed.data.department_id).maybeSingle();
      if (!dep) return fail("validation_error", t("Departamento não encontrado."), 422, { requestId });
    }
    mudanca.department_id = parsed.data.department_id;
  }
  if (parsed.data.overrides !== undefined) {
    const fora = await idsForaDaOrganizacao(db, orgId, parsed.data.overrides, atual.overrides);
    if (fora) return fail("validation_error", t(fora === "canais" ? "Um dos canais não é desta empresa." : "Um dos funis não é desta empresa."), 422, { requestId });
    // `{}` não ajusta nada: grava null, que é "sem ajuste" e não liga o recorte por engano.
    const vazio = parsed.data.overrides !== null && Object.keys(parsed.data.overrides).length === 0;
    mudanca.permission_overrides = vazio ? null : parsed.data.overrides;
  }
  if (Object.keys(mudanca).length === 0) return ok(atual, { requestId });
  const { data, error } = await db
    .from("user_organizations")
    .update(mudanca)
    .eq("organization_id", orgId)
    .eq("user_id", userId)
    .is("revoked_at", null)
    .select("id")
    .maybeSingle();
  if (error) return fail("internal_error", t("Não foi possível salvar as permissões."), 500, { requestId });
  if (!data) return fail("conflict", t("O vínculo mudou. Atualize e tente novamente."), 409, { requestId });
  void audit({
    action: "team.permissions_updated",
    organizationId: orgId,
    actorUserId: authz.user.id,
    resourceType: "membership",
    resourceId: atual.membership_id,
    requestId,
    metadata: {
      user_id: userId,
      antes: { department_id: atual.department?.id ?? null, overrides: atual.overrides },
      depois: mudanca,
    },
  });
  const depois = await ler(db, orgId, userId);
  const fora = await avisarItensForaDoAlcance(orgId, [userId]);
  return ok({ ...depois, itens_fora_do_alcance: fora[0] ?? null }, { requestId });
}

