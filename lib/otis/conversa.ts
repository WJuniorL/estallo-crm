/**
 * A conversa com o Otis é de UMA pessoa. No navegador a RLS já garante
 * (`conversations_otis_privada_*`); esta função é para os caminhos que usam
 * service role (MCP, token de API), onde não há policy no meio.
 */
import type { Actor } from "@/lib/api/handlers/types";
import { fail } from "@/lib/api/wrappers";
import { traduzir } from "@/lib/i18n/dicionario";
import type { Idioma } from "@/lib/i18n/idiomas";

export function conversaDoOtisDeOutro(
  otisUserId: string | null | undefined,
  actor: Actor,
): boolean {
  return Boolean(otisUserId) && !(actor.type === "user" && actor.id === otisUserId);
}

/**
 * Nota, agendamento, encerramento, atribuição e sugestão de IA são gestos de
 * ATENDIMENTO: escrevem fora da conversa (equipe, fila, automações, coins). Na
 * conversa com o Otis o servidor recusa, mesmo para o dono.
 */
export function recusaDoOtis(requestId: string, idioma: Idioma): Response {
  return fail("unprocessable", traduzir("Isso não está disponível na conversa com o Otis.", idioma), 422, { requestId });
}

/** O CHECK do banco que impede atribuir a conversa do Otis (migration 0734). */
export const CHECK_DO_OTIS = "conversations_otis_check";
