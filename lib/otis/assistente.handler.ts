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
const VALIDADE_DA_PROPOSTA_MS = 30 * 60_000;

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

  // Antes do modelo: o evento reentregue não gasta outra ida ao provedor. O
  // unique de `external_id` no insert continua sendo a garantia.
  const externalId = `otis-resposta:${messageId}`;
  const jaFoi = await admin
    .from("messages")
    .select("id")
    .eq("organization_id", row.organization_id)
    .eq("external_id", externalId)
    .maybeSingle();
  if (jaFoi.error) return resultado("error", jaFoi.error.message);
  if (jaFoi.data) return resultado("skipped", "ja_respondida");

  const { texto, proposta } = await responderAoOtis({
    organizationId: row.organization_id,
    userId: c.otis_user_id,
    conversationId,
    messageId,
    idioma: normalizarIdioma(c.organizations?.locale),
  });
  const agora = new Date().toISOString();
  // A proposta antes da mensagem: o botão nunca aparece apontando para nada.
  let cartao: Record<string, unknown> | undefined;
  if (proposta) {
    const expiraEm = new Date(Date.now() + VALIDADE_DA_PROPOSTA_MS).toISOString();
    const { error: erroDaProposta } = await admin.from("otis_propostas").upsert({
      pergunta_id: messageId,
      organization_id: row.organization_id,
      user_id: c.otis_user_id,
      acao: proposta.acao,
      dados: proposta.dados,
      expira_em: expiraEm,
    });
    if (erroDaProposta) return resultado("error", erroDaProposta.message);
    cartao = { otis_proposta: { id: messageId, ...proposta, expira_em: expiraEm } };
  }
  const { error: erroDaResposta } = await admin.from("messages").insert({
    organization_id: row.organization_id,
    conversation_id: conversationId,
    channel_session_id: c.channel_session_id,
    contact_id: c.contact_id,
    external_id: externalId,
    type: "text",
    direction: "inbound",
    status: "received",
    sent_via: "system",
    body: texto,
    sent_at: agora,
    ...(cartao ? { metadata: cartao as never } : {}),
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
  // Chama o modelo: empresa parada não gasta.
  naOrgParada: "pula",
  // A resposta pode levar até 90 s: não pode segurar o atendimento.
  raia: "lenta",
  handle,
};
