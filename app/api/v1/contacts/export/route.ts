import { requireSupportWrite } from "@/lib/impersonate/support";
/**
 * POST /api/v1/contacts/export — CSV dos contatos marcados ou do filtro atual
 * da tela (`{ alvo: { ids } | { filtro } }`, o mesmo alvo de `/bulk`). POST e
 * não GET porque a seleção pode ter milhares de ids, que não cabem numa URL.
 *
 * Exportar é ler muito dado pessoal de uma vez: cada exportação fica na
 * auditoria, com o filtro e a quantidade. O suporte só-leitura não exporta.
 */
import { randomUUID } from "node:crypto";
import { type NextRequest } from "next/server";
import { z } from "zod";

import { fail } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { alvoSchema, contatosDoFiltro, csvDosContatos, TETO_EM_MASSA } from "@/lib/contacts/em-massa";
import { createClient } from "@/lib/supabase/server";
import type { Contact } from "@/lib/types/contacts";

export const dynamic = "force-dynamic";

const COLUNAS_DO_CSV =
  "id, name, display_name, phone_number, email, tags, birthdate, source, created_at, last_activity_at, is_anonymized";

export async function POST(req: NextRequest): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const authz = await requireRole("agent", { requestId, resource: "contacts", acao: "exportar" });
  if (!authz.ok) return authz.response;

  const corpo = z.object({ alvo: alvoSchema }).strict().safeParse(await req.json().catch(() => null));
  if (!corpo.success) return fail("validation_error", "Pedido inválido.", 422, { requestId });
  const { alvo } = corpo.data;

  const supabase = await createClient();
  const ctx = {
    organization_id: authz.org.orgId,
    actor: { type: "user" as const, id: authz.user.id },
    requestId,
    idioma: authz.user.idioma,
  };

  let contatos: Contact[] = [];
  let truncado = false;
  if ("ids" in alvo) {
    // RLS + organização da sessão: id de outra organização simplesmente não volta.
    for (let i = 0; i < alvo.ids.length; i += 200) {
      const { data, error } = await supabase
        .from("contacts")
        .select(COLUNAS_DO_CSV)
        .eq("organization_id", ctx.organization_id)
        .is("is_merged_into", null)
        .in("id", alvo.ids.slice(i, i + 200))
        .order("created_at", { ascending: true });
      if (error) return fail("internal_error", error.message, 500, { requestId });
      contatos.push(...((data ?? []) as unknown as Contact[]));
    }
  } else {
    ({ contatos, truncado } = await contatosDoFiltro(supabase, ctx, alvo.filtro));
  }
  contatos = contatos.filter((c) => !c.is_anonymized);

  await audit({
    action: "contact.exported",
    actorUserId: authz.user.id,
    organizationId: ctx.organization_id,
    resourceType: "contact",
    metadata: {
      por: "ids" in alvo ? "selecao" : "filtro",
      ...("filtro" in alvo ? { filtro: alvo.filtro } : {}),
      total: contatos.length,
      truncado,
    },
    requestId,
  });

  const dia = new Date().toISOString().slice(0, 10);
  return new Response(csvDosContatos(contatos), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="contatos-${dia}.csv"`,
      "X-Request-Id": requestId,
      ...(truncado ? { "X-Export-Truncado": String(TETO_EM_MASSA) } : {}),
    },
  });
}
