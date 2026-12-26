/**
 * GET /api/v1/contacts/[id]/crm-summary — o resumo de CRM do painel do inbox.
 *
 * POR QUE ESTA ROTA EXISTE (não é organização, é correção de defeito):
 * o `CRMSidePanel` consultava `crm_leads`, `orders` e `crm_lead_activities`
 * DIRETO do navegador, pelo cliente de browser. O cookie de sessão é httpOnly
 * (CLAUDE.md), então o supabase-js do browser não enxerga a sessão e as
 * consultas saem como **anônimas** — provado lendo o `role` do token: `anon`,
 * com um gerente logado na tela.
 *
 * O efeito era pior que um erro:
 *   crm_leads           → a policy chama fn_can_view_lead, que `anon` não pode
 *                         executar → 401 / 42501
 *   crm_lead_activities → a policy usa fn_user_org_ids, que é PUBLIC → `anon`
 *                         chama, avalia falso → **200 com lista vazia**
 *   orders              → idem
 * Um erro e dois silêncios, e a tela traduzia os três para "Sem leads." — uma
 * afirmação sobre o NEGÓCIO feita em cima de uma falha de permissão.
 *
 * A correção **não** é dar EXECUTE a `anon`: `fn_can_view_lead` é primitiva de
 * autorização, e a policy a usa para decidir quem enxerga o quê. É trazer a
 * leitura para o servidor, onde a sessão existe — mesma decisão que o repo já
 * tomou para o fetch do board e para o token de realtime.
 *
 * **Um pedido, um veredito.** As três consultas falham juntas de propósito: a
 * alternativa (status por seção) triplicaria os estados no componente, e a
 * doença que esta rota cura é exatamente estados distintos colapsados num só.
 */
import { createAdminClient } from "@/lib/supabase/admin";
import { prospectEnrichmentSchema } from "@/lib/prospecting/schema";
import { randomUUID } from "node:crypto";
import { type NextRequest } from "next/server";
import { z } from "zod";

import { ok, fail } from "@/lib/api/wrappers";
import { camposDoFunil, settingsDoEmbed } from "@/lib/leads/campos-do-funil";
import { createClient } from "@/lib/supabase/server";
import { nomesDosAtendentes } from "@/lib/users/nome-do-atendente";

export const dynamic = "force-dynamic";

/**
 * Sem o embed do funil o painel não consegue montar os campos customizados.
 * Nome do funil e da etapa entram porque dois leads de mesmo título em funis
 * diferentes ficavam idênticos na lista (#943). `!inner` para filtrar funil
 * arquivado no banco, antes do `limit(3)` — `pipeline_id` é NOT NULL.
 */
// `stage_id` e as `etapas` do funil alimentam o seletor de etapa do painel: mover
// o negócio (ex.: "Pedido confirmado") direto da conversa, sem ir ao quadro.
const LEAD_COLS =
  "id, title, status, lost_reason, value_cents, currency, updated_at, expected_close_date, pipeline_id, stage_id, custom_fields, crm_pipelines!inner(name, settings, is_archived, etapas:crm_stages!crm_stages_pipeline_id_fkey(id, name, position, is_won, is_lost, is_archived)), crm_stages!crm_leads_stage_id_fkey(name)";
const ORDER_COLS = "id, external_id, status, total_cents, currency, created_at";
/** Acompanha o que a timeline mostra — `reason` e `actor_kind` inclusive. */
/**
 * `performed_by_user_id` entra porque a timeline dizia "Você/time" para TODA
 * ação humana — o painel sabia que uma pessoa agiu e nunca QUAL. Com a troca de
 * comando virando linha da timeline, "Transferiu a conversa · Você/time" seria a
 * resposta errada para a pergunta que a entrega existe para responder.
 */
const ACTIVITY_COLS =
  "id, type, source_module, performed_at, payload, reason, actor_kind, performed_by_user_id";
export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
): Promise<Response> {
  const requestId = randomUUID();
  const { id: contactId } = await ctx.params;
  // "Ver mais" do painel do inbox pede de 3 em 3. Teto de 60: é um resumo.
  const limiteDeLeads = z.coerce.number().int().min(1).max(60).catch(3)
    .parse(req.nextUrl.searchParams.get("leads_limit") ?? undefined);

  const supabase = await createClient();
  const {
    data: { user },
    error: authErr,
  } = await supabase.auth.getUser();
  if (authErr || !user) {
    return fail("unauthenticated", "Auth required.", 401, { requestId });
  }

  const { data: contactScope, error: scopeError } = await supabase.from("contacts")
    .select("organization_id, is_anonymized").eq("id", contactId).maybeSingle();
  if (scopeError) return fail("internal_error", scopeError.message, 500, { requestId });
  if (!contactScope) return fail("not_found", "Contato não encontrado.", 404, { requestId });
  // Candidates are worker-only. Authorize the contact through RLS first, then
  // scope this read to that exact contact and organization. Never expose raw data.
  const enrichment = await (async () => {
    if (contactScope.is_anonymized) return { enrichment: null, enrichment_error: false };
    try {
      const result = await createAdminClient().from("prospecting_candidates")
        .select("data, created_at")
        .eq("organization_id", contactScope.organization_id).eq("contact_id", contactId)
        .order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (result.error) return { enrichment: null, enrichment_error: true };
      if (!result.data) return { enrichment: null, enrichment_error: false };
      const parsed = prospectEnrichmentSchema.safeParse(result.data.data);
      return parsed.success
        ? { enrichment: { ...parsed.data, collected_at: result.data.created_at }, enrichment_error: false }
        : { enrichment: null, enrichment_error: true };
    } catch {
      return { enrichment: null, enrichment_error: true };
    }
  })();
  const [leads, orders, activities] = await Promise.all([
    supabase
      .from("crm_leads")
      .select(LEAD_COLS, { count: "exact" })
      .eq("contact_id", contactId).eq("organization_id", contactScope.organization_id)
      // Arquivar o funil não fecha os leads; sem isto eles seguiam aqui como abertos.
      .eq("crm_pipelines.is_archived", false)
      .order("updated_at", { ascending: false })
      .limit(limiteDeLeads),
    supabase
      .from("orders")
      .select(ORDER_COLS)
      .eq("contact_id", contactId).eq("organization_id", contactScope.organization_id)
      .order("created_at", { ascending: false })
      .limit(3),
    // 12 e não 5. A janela de 5 foi dimensionada quando a timeline não recebia
    // troca de comando: agora um atendimento normal (assumiu → transferiu →
    // liberou → voltou ao automático) gasta QUATRO linhas sozinho, e com 5 o
    // painel mostraria só a movimentação de dono, empurrando para fora o que o
    // negócio fez. 12 cabe sem rolagem própria na coluna de 296px.
    supabase
      .from("crm_lead_activities")
      .select(ACTIVITY_COLS)
      .eq("contact_id", contactId).eq("organization_id", contactScope.organization_id)
      .order("performed_at", { ascending: false })
      .limit(12),
  ]);

  // A falha SOBE. Engolir aqui devolveria lista vazia ao cliente e recriaria,
  // do lado do servidor, exatamente a mentira que esta rota veio desfazer.
  const falha = leads.error ?? orders.error ?? activities.error;
  if (falha) {
    return fail("internal_error", falha.message, 500, { requestId });
  }

  // QUEM agiu, e não só "uma pessoa". O lookup roda sobre os autores DISTINTOS
  // da janela (12 linhas, quase sempre 1 ou 2 pessoas), e degrada declarado
  // quando não há service role — a tela cai no rótulo genérico que ela já usava.
  const linhas = (activities.data ?? []) as Array<{
    performed_by_user_id?: string | null;
    [k: string]: unknown;
  }>;
  const nomes = await nomesDosAtendentes(linhas.map((a) => a.performed_by_user_id ?? null));

  return ok(
    {
      ...enrichment,
      leads: (leads.data ?? []).map((row) => comCamposDoFunil(row as Record<string, unknown>)),
      leads_total: leads.count ?? (leads.data ?? []).length,
      orders: orders.data ?? [],
      activities: linhas.map((a) => ({
        ...a,
        performed_by_name: a.performed_by_user_id
          ? (nomes.get(a.performed_by_user_id) ?? null)
          : null,
      })),
    },
    { requestId },
  );
}

function comCamposDoFunil(row: Record<string, unknown>) {
  const { crm_pipelines, crm_stages, ...lead } = row;
  return {
    ...lead,
    field_defs: camposDoFunil(settingsDoEmbed(crm_pipelines)),
    funil_nome: nomeDoEmbed(crm_pipelines),
    etapa_nome: nomeDoEmbed(crm_stages),
    etapas_do_funil: etapasDoEmbed(crm_pipelines),
  };
}

/** As etapas ATIVAS do funil do negócio, na ordem do quadro. */
function etapasDoEmbed(embed: unknown): Array<{ id: string; name: string; is_won: boolean; is_lost: boolean }> {
  const alvo = Array.isArray(embed) ? embed[0] : embed;
  const etapas = (alvo as { etapas?: unknown } | null)?.etapas;
  if (!Array.isArray(etapas)) return [];
  return (etapas as Array<{ id: string; name: string; position: number | string; is_won: boolean; is_lost: boolean; is_archived: boolean }>)
    .filter((e) => !e.is_archived)
    .sort((a, b) => Number(a.position) - Number(b.position))
    .map((e) => ({ id: e.id, name: e.name, is_won: e.is_won, is_lost: e.is_lost }));
}

function nomeDoEmbed(embed: unknown): string | null {
  const alvo = Array.isArray(embed) ? embed[0] : embed;
  const nome = (alvo as { name?: unknown } | null)?.name;
  return typeof nome === "string" ? nome : null;
}
