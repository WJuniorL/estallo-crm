/**
 * Começa uma automação de início manual para um contato — quem chama é o agente
 * de IA ou outra automação. Só emite o evento: dali em diante é o caminho de
 * todos os gatilhos (mesma janela, mesmas guardas, mesmo histórico).
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { temEspera, type ActionDef } from "@/lib/automation/run-executor";
import { GATILHO_MANUAL } from "@/lib/schemas/webhooks";

/** Uma automação inicia outra, que inicia outra: depois disso é laço. */
export const MAX_ENCADEAMENTO = 3;

export type RecusaDoInicio =
  | "automacao_nao_encontrada"
  | "automacao_desligada"
  | "contato_nao_encontrado"
  | "ja_em_andamento"
  | "encadeamento_demais";

export async function iniciarAutomacao(
  admin: SupabaseClient,
  p: { organizationId: string; ruleId: string; contactId: string; origem: string; profundidade?: number },
): Promise<{ ok: true } | { ok: false; motivo: RecusaDoInicio }> {
  const profundidade = p.profundidade ?? 0;
  if (profundidade > MAX_ENCADEAMENTO) return { ok: false, motivo: "encadeamento_demais" };

  const org = p.organizationId;
  const [regra, contato, emAndamento, negocios] = await Promise.all([
    admin
      .from("automation_rules")
      .select("is_active, actions")
      .eq("organization_id", org)
      .eq("id", p.ruleId)
      .eq("trigger_event", GATILHO_MANUAL)
      .maybeSingle(),
    admin.from("contacts").select("id").eq("organization_id", org).eq("id", p.contactId).maybeSingle(),
    admin
      .from("automation_rule_runs")
      .select("id")
      .eq("organization_id", org)
      .eq("contact_id", p.contactId)
      .eq("holds_contact", true)
      .limit(1),
    admin
      .from("crm_leads")
      .select("id")
      .eq("organization_id", org)
      .eq("contact_id", p.contactId)
      .eq("status", "open")
      .order("updated_at", { ascending: false })
      .limit(1),
  ]);
  const erro = regra.error ?? contato.error ?? emAndamento.error ?? negocios.error;
  if (erro) throw new Error(erro.message);

  const r = regra.data as { is_active: boolean; actions: ActionDef[] | null } | null;
  if (!r) return { ok: false, motivo: "automacao_nao_encontrada" };
  if (!r.is_active) return { ok: false, motivo: "automacao_desligada" };
  if (!contato.data) return { ok: false, motivo: "contato_nao_encontrado" };
  // Só uma execução com espera fala com o contato por vez; recusar aqui é o que
  // deixa o agente saber, em vez de o bloqueio aparecer só no Histórico.
  if (temEspera(r.actions ?? []) && emAndamento.data?.length) return { ok: false, motivo: "ja_em_andamento" };

  const { error } = await admin.rpc("emit_event" as never, {
    p_event_type: GATILHO_MANUAL,
    p_entity_kind: "contact",
    p_entity_id: p.contactId,
    p_payload: {
      rule_id: p.ruleId,
      contact_id: p.contactId,
      lead_id: (negocios.data?.[0] as { id: string } | undefined)?.id ?? null,
      profundidade,
    },
    p_metadata: { actor_kind: "system", source: p.origem },
    p_organization_id: org,
  } as never);
  if (error) throw new Error(error.message);
  return { ok: true };
}
