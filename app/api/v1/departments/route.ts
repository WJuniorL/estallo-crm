/**
 * GET/POST /api/v1/departments — departamentos da organização ativa (spec 23). Só administrador.
 * A organização vem da sessão; a RLS de `departments` também só deixa o administrador escrever.
 */
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { z } from "zod";

import { chaveDaRequisicao, comIdempotencia } from "@/lib/api/idempotency";
import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { traduzir } from "@/lib/i18n/dicionario";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { idsForaDaOrganizacao } from "@/lib/permissoes/api";
import type { Permissoes } from "@/lib/permissoes/efetiva";
import { permissoesSchema } from "@/lib/permissoes/schema";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const corpoDoDepartamento = z
  .object({ name: z.string().trim().min(1).max(80), permissions: permissoesSchema })
  .strict();

export async function GET(): Promise<Response> {
  const requestId = randomUUID();
  const authz = await requireRole("admin", { requestId, resource: "departments" });
  if (!authz.ok) return authz.response;
  const db = await createClient();
  const [deps, membros] = await Promise.all([
    db.from("departments").select("id, name, permissions, created_at, updated_at").eq("organization_id", authz.org.orgId).order("name"),
    db.from("user_organizations").select("department_id").eq("organization_id", authz.org.orgId).is("revoked_at", null).not("department_id", "is", null),
  ]);
  if (deps.error || membros.error) return fail("internal_error", "Não foi possível ler os departamentos.", 500, { requestId });
  const contagem = new Map<string, number>();
  for (const m of membros.data ?? []) if (m.department_id) contagem.set(m.department_id, (contagem.get(m.department_id) ?? 0) + 1);
  return ok((deps.data ?? []).map((d) => ({ ...d, members_count: contagem.get(d.id) ?? 0 })), { requestId });
}

export async function POST(req: NextRequest): Promise<Response> {
  const denied = await requireSupportWrite();
  if (denied) return denied;
  const requestId = randomUUID();
  const authz = await requireRole("admin", { requestId, resource: "departments" });
  if (!authz.ok) return authz.response;
  const t = (texto: string) => traduzir(texto, authz.user.idioma);
  const parsed = corpoDoDepartamento.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail("validation_error", t("Confira o nome e as permissões."), 422, { requestId, details: parsed.error.flatten() });
  const db = await createClient();
  const orgId = authz.org.orgId;
  const fora = await idsForaDaOrganizacao(db, orgId, parsed.data.permissions as Permissoes, null);
  if (fora) return fail("validation_error", t(fora === "canais" ? "Um dos canais não é desta empresa." : "Um dos funis não é desta empresa."), 422, { requestId });

  const criar = async () => {
    const { data, error } = await db
      .from("departments")
      .insert({ organization_id: orgId, name: parsed.data.name, permissions: parsed.data.permissions })
      .select("id, name, permissions, created_at, updated_at")
      .single();
    if (error) throw error;
    void audit({
      action: "department.created",
      organizationId: orgId,
      actorUserId: authz.user.id,
      resourceType: "department",
      resourceId: data.id,
      requestId,
      metadata: { name: data.name, permissions: data.permissions },
    });
    return { ...data, members_count: 0 };
  };

  try {
    const chave = chaveDaRequisicao(req);
    if (chave === null) return ok(await criar(), { requestId, status: 201 });
    const desfecho = await comIdempotencia({
      db, organizationId: orgId, endpoint: "POST /api/v1/departments", chave, corpo: parsed.data,
      executar: async () => ({ resposta: await criar(), status: 201 }),
    });
    if (desfecho.tipo === "conflito")
      return fail("idempotency_conflict", t("Esta chave de idempotência já foi usada com outro conteúdo."), 409, { requestId });
    if (desfecho.tipo === "em_curso")
      return fail("idempotency_in_progress", t("A mesma requisição ainda está em curso. Tente de novo em instantes."), 409, { requestId });
    return ok(desfecho.resposta, { requestId, status: 201 });
  } catch (err) {
    if ((err as { code?: string }).code === "23505")
      return fail("conflict", t("Já existe um departamento com esse nome."), 409, { requestId });
    return fail("internal_error", t("Não foi possível criar o departamento."), 500, { requestId });
  }
}
