import { requireSupportWrite } from "@/lib/impersonate/support";
/**
 * GET/PUT /api/v1/pipelines/[id]/config — a configuração COMPLETA do funil, lida e gravada de uma vez.
 *
 * É a porta da tela Configurações › Funis (v8): a tela carrega o funil inteiro (etapas ativas e
 * arquivadas com a contagem de leads, vocabulário, motivos, exigências e as 7 regras do agente),
 * edita um rascunho e grava o estado FINAL num PUT só. O PUT roda `fn_pipeline_apply_config`
 * (migration 0761): transação única, revisão otimista (`expected_revision`) e a transferência de
 * leads de etapa arquivada/excluída — nada é gravado pela metade.
 *
 * Auth: cookie de sessão, manager+. `organization_id` vem do JWT, nunca do body; o client é o do
 * usuário (RLS vale) e o filtro explícito de organização é a rede que sobra.
 */
import { randomUUID } from "node:crypto";
import { type NextRequest } from "next/server";

import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { LEAD_STAGES } from "@/lib/agent-engine/agent/lead-state";
import { traduzir } from "@/lib/i18n/dicionario";
import { podeAdministrarEmpresa } from "@/lib/auth/pode-administrar-empresa";
import { comSlugs, configDoFunilSchema, normalizarPipeline, pipelineIgual, recusaDoBanco } from "@/lib/pipelines/config-do-funil";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

interface RouteCtx {
  params: Promise<{ id: string }>;
}

type Motivo = string | { label?: unknown; categoria?: unknown };

export async function GET(_req: NextRequest, ctx: RouteCtx): Promise<Response> {
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "crm_pipelines" });
  if (!authz.ok) return authz.response;
  const t = (texto: string) => traduzir(texto, authz.user.idioma);
  const orgId = authz.org.orgId;
  const { id } = await ctx.params;
  const supabase = await createClient();

  const { data: funil, error: erroFunil } = await supabase
    .from("crm_pipelines")
    .select("id, name, slug, is_default, is_client_pipeline, is_archived, vocabulary, settings")
    .eq("id", id)
    .eq("organization_id", orgId)
    .maybeSingle();
  if (erroFunil) return fail("internal_error", erroFunil.message, 500, { requestId });
  if (!funil) return fail("not_found", t("Funil não encontrado."), 404, { requestId });

  const { data: etapas, error: erroEtapas } = await supabase
    .from("crm_stages")
    .select(
      "id, name, slug, color, position, is_won, is_lost, is_archived, win_probability, expected_duration_hours, avisar_na_central, agent_stage_hint, last_change_actor_kind, last_change_at",
    )
    .eq("pipeline_id", id)
    .eq("organization_id", orgId)
    .order("position", { ascending: true });
  if (erroEtapas) return fail("internal_error", erroEtapas.message, 500, { requestId });

  const { data: regras, error: erroRegras } = await supabase
    .from("crm_agent_stage_rules")
    .select("momento, acao, dest_pipeline_id, dest_stage_id")
    .eq("pipeline_id", id)
    .eq("organization_id", orgId);
  if (erroRegras) return fail("internal_error", erroRegras.message, 500, { requestId });

  // Quem, em OUTROS funis, aponta para etapas deste: impede arquivar/excluir a etapa (e o funil).
  const { data: externas, error: erroExternas } = await supabase
    .from("crm_agent_stage_rules")
    .select("pipeline_id, momento, dest_stage_id")
    .eq("dest_pipeline_id", id)
    .eq("organization_id", orgId)
    .neq("pipeline_id", id);
  if (erroExternas) return fail("internal_error", erroExternas.message, 500, { requestId });
  const idsDeOrigem = [...new Set((externas ?? []).map((x) => x.pipeline_id as string))];
  const { data: origens } = idsDeOrigem.length
    ? await supabase.from("crm_pipelines").select("id, name").eq("organization_id", orgId).in("id", idsDeOrigem)
    : { data: [] as Array<{ id: string; name: string }> };
  const nomeDe = new Map((origens ?? []).map((o) => [o.id as string, o.name as string]));

  const { data: revisao, error: erroRevisao } = await supabase.rpc("fn_pipeline_revision", {
    p_pipeline: id,
  });
  if (erroRevisao) return fail("internal_error", erroRevisao.message, 500, { requestId });

  // Contagem EXATA por etapa (head count): é o número que a transferência de leads confere de novo ao salvar.
  const contagens = await Promise.all(
    (etapas ?? []).map(async (e) => {
      const { count } = await supabase
        .from("crm_leads")
        .select("id", { count: "exact", head: true })
        .eq("organization_id", orgId)
        .eq("stage_id", e.id);
      return [e.id as string, count ?? 0] as const;
    }),
  );
  const leads = new Map(contagens);

  // Regra efetiva por momento: a linha de `crm_agent_stage_rules` (cópia ou outro funil) ou, na falta
  // dela, o hint legado (mover dentro do MESMO funil — 0084). Nada de regra = «não mover».
  const regraPorMomento = new Map((regras ?? []).map((r) => [r.momento as string, r]));
  const rules = LEAD_STAGES.map((momento) => {
    const r = regraPorMomento.get(momento);
    if (r) {
      return { momento, acao: r.acao as "move" | "copy", dest_pipeline_id: r.dest_pipeline_id as string, dest_stage_id: r.dest_stage_id as string };
    }
    const porHint = (etapas ?? []).find((e) => !e.is_archived && e.agent_stage_hint === momento);
    return porHint
      ? { momento, acao: "move" as const, dest_pipeline_id: id, dest_stage_id: porHint.id as string }
      : { momento, acao: "none" as const, dest_pipeline_id: null, dest_stage_id: null };
  });

  return ok(
    {
      revision: revisao as string,
      pipeline: {
        id: funil.id,
        name: funil.name,
        slug: funil.slug,
        is_default: funil.is_default,
        is_client_pipeline: funil.is_client_pipeline ?? false,
        is_archived: funil.is_archived,
        ...normalizarPipeline(funil),
      },
      stages: (etapas ?? []).map((e) => ({
        id: e.id,
        name: e.name,
        slug: e.slug,
        color: e.color,
        is_won: e.is_won,
        is_lost: e.is_lost,
        is_archived: e.is_archived,
        win_probability: e.win_probability,
        expected_duration_hours: e.expected_duration_hours === null ? null : Number(e.expected_duration_hours),
        avisar_na_central: e.avisar_na_central === true,
        leads: leads.get(e.id as string) ?? 0,
        last_change_actor_kind: e.last_change_actor_kind ?? null,
        last_change_at: e.last_change_at ?? null,
      })),
      /** Regras de OUTROS funis que usam etapas deste como destino. */
      externas: (externas ?? []).map((x) => ({
        stage_id: x.dest_stage_id as string,
        pipeline_id: x.pipeline_id as string,
        pipeline_name: nomeDe.get(x.pipeline_id as string) ?? "—",
        momento: x.momento as string,
      })),
      rules,
    },
    { requestId },
  );
}

export async function PUT(req: NextRequest, ctx: RouteCtx): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;

  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "crm_pipelines" });
  if (!authz.ok) return authz.response;
  const t = (texto: string) => traduzir(texto, authz.user.idioma);
  const orgId = authz.org.orgId;
  const { id } = await ctx.params;

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return fail("invalid_request", t("Corpo não é JSON válido."), 400, { requestId });
  }
  const parsed = configDoFunilSchema.safeParse(json);
  if (!parsed.success) {
    return fail("unprocessable_entity", t("Confira os campos da configuração do funil."), 422, {
      requestId,
      details: parsed.error.flatten(),
    });
  }

  const supabase = await createClient();

  // Vocabulário, motivos e exigências são de ADMIN (como `updatePipelineConfig` sempre foi): manager
  // edita etapas e regras, e mandar esses campos DIFERENTES do gravado é recusado, não ignorado.
  const ehAdmin = podeAdministrarEmpresa(authz.user, authz.org);
  if (!ehAdmin) {
    const { data: atual, error: erroAtual } = await supabase
      .from("crm_pipelines")
      .select("vocabulary, settings")
      .eq("id", id)
      .eq("organization_id", orgId)
      .maybeSingle();
    if (erroAtual) return fail("internal_error", erroAtual.message, 500, { requestId });
    if (!atual) return fail("not_found", t("Funil não encontrado."), 404, { requestId });
    if (!pipelineIgual(parsed.data.pipeline, normalizarPipeline(atual))) {
      return fail("forbidden", t("Só administradores mudam vocabulário, motivos e exigências do funil."), 403, { requestId });
    }
  }

  const { data: existentes, error: erroSlugs } = await supabase
    .from("crm_stages")
    .select("slug")
    .eq("pipeline_id", id)
    .eq("organization_id", orgId);
  if (erroSlugs) return fail("internal_error", erroSlugs.message, 500, { requestId });

  const { data, error } = await supabase.rpc("fn_pipeline_apply_config", {
    p_org: orgId,
    p_pipeline: id,
    p_payload: comSlugs(
      parsed.data,
      (existentes ?? []).map((s) => s.slug as string),
    ) as never,
    p_actor_kind: "user",
  });
  if (error) {
    const recusa = recusaDoBanco(error);
    if (recusa) {
      return fail(recusa.codigo === "revisao_antiga" ? "state_conflict" : "unprocessable_entity", t(recusa.mensagem), recusa.status, {
        requestId,
        details: { codigo: recusa.codigo },
      });
    }
    return fail("internal_error", error.message, 500, { requestId });
  }

  void audit({
    action: "pipeline.config_updated",
    actorUserId: authz.user.id,
    organizationId: orgId,
    resourceType: "crm_pipeline",
    resourceId: id,
    requestId,
    metadata: {
      etapas: parsed.data.stages.length,
      excluidas: parsed.data.deletes.length,
      transferencias: parsed.data.moves.length,
    },
  });
  return ok(data as Record<string, unknown>, { requestId });
}
