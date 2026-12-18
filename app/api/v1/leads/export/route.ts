import { requireSupportWrite } from "@/lib/impersonate/support";
/**
 * POST /api/v1/leads/export — CSV dos leads de UM funil (`{ pipeline_id, ids? }`).
 *
 * Sem `ids`, sai o funil inteiro; com `ids`, só esses (é o que a tela manda
 * quando há filtro: a planilha tem o que a pessoa está vendo). POST e não GET
 * porque a lista de ids pode ter milhares de itens, que não cabem numa URL.
 *
 * Lê pelo client da SESSÃO: a RLS e a visibilidade por funil do papel valem
 * como na tela. Exportar é levar muito dado pessoal de uma vez, então cada
 * exportação fica na auditoria (funil, quantidade, se foi o filtro) e o
 * suporte só-leitura não exporta. Os cabeçalhos são os do importador
 * (`lib/leads/exportar.ts`): a planilha volta pelo "Importar".
 */
import { randomUUID } from "node:crypto";
import { type NextRequest } from "next/server";
import { z } from "zod";

import { fail } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { TETO_EM_MASSA } from "@/lib/contacts/em-massa";
import { csvDosLeads, type LinhaExportadaDeLead } from "@/lib/leads/exportar";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const COLUNAS =
  "id, title, description, value_cents, source, tags, status, stage_id, created_at, contato:contacts!crm_leads_contact_id_fkey(name, display_name, phone_number, email)";

const corpoSchema = z
  .object({
    pipeline_id: z.uuid(),
    ids: z.array(z.uuid()).max(TETO_EM_MASSA).optional(),
  })
  .strict();

export async function POST(req: NextRequest): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const authz = await requireRole("agent", { requestId, resource: "crm_leads" });
  if (!authz.ok) return authz.response;

  const corpo = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return fail("validation_error", "Pedido inválido.", 422, { requestId });
  const { pipeline_id: pipelineId, ids } = corpo.data;

  const orgId = authz.org.orgId;
  const supabase = await createClient();

  const { data: etapas, error: erroEtapas } = await supabase
    .from("crm_stages")
    .select("id, name")
    .eq("organization_id", orgId)
    .eq("pipeline_id", pipelineId);
  if (erroEtapas) return fail("internal_error", erroEtapas.message, 500, { requestId });
  const nomeDaEtapa = new Map((etapas ?? []).map((e) => [e.id, e.name as string]));

  type Linha = Omit<LinhaExportadaDeLead, "etapa"> & { stage_id: string };
  const leads: LinhaExportadaDeLead[] = [];
  let truncado = false;
  const empilhar = (linhas: Linha[]) => {
    for (const l of linhas) leads.push({ ...l, etapa: nomeDaEtapa.get(l.stage_id) ?? null });
  };

  if (ids) {
    // RLS + organização + funil: id de outro funil ou outra empresa não volta.
    for (let i = 0; i < ids.length; i += 200) {
      const { data, error } = await supabase
        .from("crm_leads")
        .select(COLUNAS)
        .eq("organization_id", orgId)
        .eq("pipeline_id", pipelineId)
        .in("id", ids.slice(i, i + 200))
        .order("created_at", { ascending: true });
      if (error) return fail("internal_error", error.message, 500, { requestId });
      empilhar((data ?? []) as unknown as Linha[]);
    }
  } else {
    const PAGINA = 1000;
    for (let de = 0; de < TETO_EM_MASSA; de += PAGINA) {
      const { data, error } = await supabase
        .from("crm_leads")
        .select(COLUNAS)
        .eq("organization_id", orgId)
        .eq("pipeline_id", pipelineId)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(de, de + PAGINA - 1);
      if (error) return fail("internal_error", error.message, 500, { requestId });
      const linhas = (data ?? []) as unknown as Linha[];
      empilhar(linhas);
      if (linhas.length < PAGINA) break;
      if (de + PAGINA >= TETO_EM_MASSA) truncado = true;
    }
  }

  await audit({
    action: "lead.exported",
    actorUserId: authz.user.id,
    organizationId: orgId,
    resourceType: "lead",
    metadata: { pipeline_id: pipelineId, por: ids ? "selecao" : "funil", total: leads.length, truncado },
    requestId,
  });

  const dia = new Date().toISOString().slice(0, 10);
  return new Response(csvDosLeads(leads), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="leads-${dia}.csv"`,
      "X-Request-Id": requestId,
      ...(truncado ? { "X-Export-Truncado": String(TETO_EM_MASSA) } : {}),
    },
  });
}
