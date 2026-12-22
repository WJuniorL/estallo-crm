import type { SupabaseClient } from "@supabase/supabase-js";

import { logger } from "@/lib/logger";

export const KIND_NPS_DETRATOR = "nps_detrator";

/**
 * Abre na Central o aviso de nota baixa.
 *
 * Quem escreve o motivo NÃO reabre a conversa, então sem este aviso ninguém da
 * equipe leria a reclamação — é o laço de retorno do módulo. O corpo leva só a
 * nota: o motivo é texto do cliente (dado pessoal) e já está na conversa, que o
 * aviso aponta; copiá-lo para a Central o deixaria fora da anonimização.
 *
 * Carimba ANTES de abrir (`aviso_detrator_em`), então uma segunda rodada do
 * mesmo evento não abre um segundo aviso. Devolve `true` quando abriu.
 */
export async function abrirAvisoDeDetrator(
  admin: SupabaseClient,
  p: { id: string; organization_id: string; conversation_id: string; nota: number },
): Promise<boolean> {
  const { data: carimbo } = await admin
    .from("nps_pesquisas")
    .update({ aviso_detrator_em: new Date().toISOString() })
    .eq("id", p.id)
    .eq("organization_id", p.organization_id)
    .is("aviso_detrator_em", null)
    .select("id")
    .maybeSingle();
  if (!carimbo) return false;

  const { error } = await admin.from("agent_inbox_items").insert({
    organization_id: p.organization_id,
    kind: KIND_NPS_DETRATOR,
    severity: "warn",
    title: `Nota ${p.nota} no NPS`,
    body: `Um cliente deu nota ${p.nota} ao atendimento. Se ele deixou um motivo, está na conversa.`,
    ref_kind: "conversation",
    ref_id: p.conversation_id,
  });
  if (error) {
    logger.warn("[nps] abertura do aviso de detrator falhou", { detail: error.message, pesquisa: p.id });
    return false;
  }
  return true;
}
