/**
 * O canal interno da conversa com o Otis. NÃO fala com API externa nenhuma.
 *
 * "Enviar" aqui é só gravar: a linha em `messages` já é a entrega. Quem acorda o
 * assistente é o banco (`fn_emit_message_event` emite `otis.mensagem_enviada`),
 * consumido por `lib/otis/assistente.handler.ts`.
 */
import type { ChannelAdapter } from "../types";

export const otisAdapter: ChannelAdapter = {
  provider: "otis",
  codes: {
    notConfigured: "otis_not_configured",
    sendFailed: "otis_send_failed",
    unknownError: "unknown_otis_error",
  },
  isConfigured: () => true,
  resolveRecipient: (input) => input.groupChatId,
  send: async () => ({ externalId: null }),
  // Não há transporte externo para cair.
  checkHealth: async () => ({ reachable: true, status: "WORKING", detail: null }),
};
