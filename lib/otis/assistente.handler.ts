/**
 * O CONSUMIDOR DE `otis.mensagem_enviada` (emitido pelo banco quando a pessoa
 * escreve na conversa dela com o Otis). Grava UMA resposta por pergunta: o
 * `external_id` derivado da pergunta bate no unique de `messages`, então
 * reentregar o evento não responde duas vezes.
 */
import type { EventHandler, EventRow, HandlerResult } from "@/lib/event-log/dispatcher";
import { normalizarIdioma } from "@/lib/i18n/idiomas";
import { createAdminClient } from "@/lib/supabase/admin";

import { responderAoOtis } from "./assistente";

const CONSUMER_KEY = "otis.assistente";

const resultado = (status: HandlerResult["status"], detail?: string): HandlerResult => ({
  consumer_key: CONSUMER_KEY,
  status,
  detail,
});

async function handle(row: EventRow): Promise<HandlerResult> {
  const { message_id: messageId, conversation_id: conversationId } = row.payload;
  if (typeof messageId !== "string" || typeof conversationId !== "string") {
    return resultado("skipped", "payload_incompleto");
  }
  const admin = createAdminClient();
  // O evento pode ser forjado por `emit_event`: tudo é relido do banco, na
  // organização do evento, e só vale mensagem do DONO da conversa.
  const { data: conversa, error } = await admin
    .from("conversations")
    .select("contact_id, channel_session_id, otis_user_id, unread_count_for_assignee, organizations(locale)")
    .eq("organization_id", row.organization_id)
    .eq("id", conversationId)
    .maybeSingle();
  if (error) return resultado("error", error.message);
  const c = conversa as unknown as {
    contact_id: string;
    channel_session_id: string;
    otis_user_id: string | null;
    unread_count_for_assignee: number;
    organizations: { locale: string | null } | null;
  } | null;
  if (!c?.otis_user_id) return resultado("skipped", "nao_e_conversa_do_otis");

  const pergunta = await admin
    .from("messages")
    .select("id")
    .eq("organization_id", row.organization_id)
    .eq("conversation_id", conversationId)
    .eq("id", messageId)
    .eq("direction", "outbound")
    .eq("sent_by_user_id", c.otis_user_id)
    .maybeSingle();
  if (pergunta.error) return resultado("error", pergunta.error.message);
  if (!pergunta.data) return resultado("skipped", "pergunta_inexistente");

  const texto = await responderAoOtis({
    organizationId: row.organization_id,
    userId: c.otis_user_id,
    conversationId,
    messageId,
    idioma: normalizarIdioma(c.organizations?.locale),
  });
  const agora = new Date().toISOString();
  const { error: erroDaResposta } = await admin.from("messages").insert({
    organization_id: row.organization_id,
    conversation_id: conversationId,
    channel_session_id: c.channel_session_id,
    contact_id: c.contact_id,
    external_id: `otis-resposta:${messageId}`,
    type: "text",
    direction: "inbound",
    status: "received",
    sent_via: "system",
    body: texto,
    sent_at: agora,
  });
  if (erroDaResposta?.code === "23505") return resultado("skipped", "ja_respondida");
  if (erroDaResposta) return resultado("error", erroDaResposta.message);

  await admin
    .from("conversations")
    .update({
      last_inbound_at: agora,
      last_message_at: agora,
      last_message_preview: texto.slice(0, 140),
      unread_count_for_assignee: c.unread_count_for_assignee + 1,
    })
    .eq("organization_id", row.organization_id)
    .eq("id", conversationId);
  return resultado("ok");
}

export const assistenteOtisHandler: EventHandler = {
  key: CONSUMER_KEY,
  events: ["otis.mensagem_enviada"],
  // Grátis e interno: nada sai para fora e nada custa.
  naOrgParada: "roda",
  handle,
};
