import type { SupabaseClient } from "@supabase/supabase-js";

import { sendMessageHandler } from "@/app/api/v1/messages/_handler";
import { transportaMensagem } from "@/lib/channels/capabilities";
import { canalAceitaTextoLivreAgora } from "@/lib/channels/janela";
import { esperarRitmo } from "@/lib/messaging/ritmo-entre-envios";

/** O que o NPS precisa saber de uma pesquisa para decidir se pode falar com o cliente. */
export interface PesquisaParaEnvio {
  id: string;
  organization_id: string;
  conversation_id: string;
  contact_id: string;
  service_revision: number | string;
  channel_session_id: string | null;
}

export type LiberacaoDeEnvio = { ok: true; canalId: string } | { ok: false; motivo: string };

/**
 * Relê o mundo ANTES de falar com o cliente: a fronteira pode ter mudado desde
 * que a pesquisa foi escolhida (a conversa reabriu, o contato pediu para
 * parar, o canal caiu). Barrar aqui é o que impede o NPS de falar a quem já
 * voltou ao atendimento ou a quem o canal não alcança mais.
 */
export async function liberarEnvio(
  admin: SupabaseClient,
  p: PesquisaParaEnvio,
  agora: Date = new Date(),
): Promise<LiberacaoDeEnvio> {
  const { data: conversa } = await admin
    .from("conversations")
    .select("status, service_revision, last_inbound_at, is_group")
    .eq("id", p.conversation_id)
    .eq("organization_id", p.organization_id)
    .maybeSingle();
  if (!conversa) return { ok: false, motivo: "conversa_sumiu" };
  if (conversa.status !== "closed" && conversa.status !== "resolved")
    return { ok: false, motivo: "conversa_reaberta" };
  if (Number(conversa.service_revision) !== Number(p.service_revision))
    return { ok: false, motivo: "conversa_reaberta" };
  if (conversa.is_group) return { ok: false, motivo: "grupo" };

  const { data: contato } = await admin
    .from("contacts")
    .select("is_blocked, is_anonymized, is_personal, phone_number")
    .eq("id", p.contact_id)
    .eq("organization_id", p.organization_id)
    .maybeSingle();
  if (!contato) return { ok: false, motivo: "contato_sumiu" };
  if (contato.is_blocked || contato.is_anonymized || contato.is_personal)
    return { ok: false, motivo: "contato_nao_recebe" };
  if (!contato.phone_number) return { ok: false, motivo: "sem_telefone" };

  if (!p.channel_session_id) return { ok: false, motivo: "sem_canal" };
  const { data: canal } = await admin
    .from("channel_sessions")
    .select("id, provider, status, archived_at, metadata")
    .eq("id", p.channel_session_id)
    .eq("organization_id", p.organization_id)
    .maybeSingle();
  const desligado = (canal?.metadata as { disabled?: boolean } | null)?.disabled === true;
  if (!canal || canal.status !== "WORKING" || canal.archived_at || desligado || !transportaMensagem(canal.provider))
    return { ok: false, motivo: "canal_indisponivel" };
  // Canal que só aceita modelo fora da janela de 24h: a v1 não envia modelo.
  if (!canalAceitaTextoLivreAgora(canal.provider, conversa.last_inbound_at ?? null, agora))
    return { ok: false, motivo: "janela_fechada" };

  return { ok: true, canalId: canal.id as string };
}

/**
 * Envia um texto do NPS pela conversa que a pesquisa já conhece.
 *
 * ⚠️ Nada de `ensureConversation`: ele chama `fn_service_begin`, que REABRE a
 * conversa fechada — e é exatamente o que o NPS existe para não fazer. Sem
 * `serviceBoundary` o `sendMessageHandler` não recusa a conversa encerrada.
 */
export async function enviarTextoDoNps(
  admin: SupabaseClient,
  p: PesquisaParaEnvio & { canalId: string },
  texto: string,
  requestId: string,
): Promise<string> {
  await esperarRitmo(p.canalId);
  const msg = await sendMessageHandler(
    admin,
    {
      organization_id: p.organization_id,
      actor: { type: "webhook_source", id: p.id },
      requestId,
    },
    { conversation_id: p.conversation_id, type: "text", body: texto } as Parameters<
      typeof sendMessageHandler
    >[2],
  );
  return msg.id;
}
