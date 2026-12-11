/**
 * O CÉREBRO DO OTIS — o ponto em que o assistente se pluga.
 *
 * Recebe a pergunta, devolve o texto da resposta. Hoje é um texto fixo: sem
 * modelo, sem Otis Coins. Trocar o corpo desta função é o trabalho do
 * assistente (plano §11.7, item 11); quem entrega a resposta na conversa e
 * garante uma resposta por pergunta é `assistente.handler.ts`.
 */
import { traduzir } from "@/lib/i18n/dicionario";
import type { Idioma } from "@/lib/i18n/idiomas";

export interface PerguntaAoOtis {
  organizationId: string;
  /** Quem perguntou: é com o papel desta pessoa que o assistente age. */
  userId: string;
  conversationId: string;
  messageId: string;
  idioma: Idioma;
}

export async function responderAoOtis(pergunta: PerguntaAoOtis): Promise<string> {
  return traduzir(
    "Oi! Eu sou o Otis. Ainda estou aprendendo a responder por aqui. Em breve vou poder ajudar com o seu CRM.",
    pergunta.idioma,
  );
}
