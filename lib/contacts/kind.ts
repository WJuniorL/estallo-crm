/**
 * `contacts.kind` fora de `person` é registro TÉCNICO: o placeholder de um grupo
 * do WhatsApp e o do assistente Otis. Nenhum dos dois entra em funil, lista,
 * export, campanha, follow-up, automação nem IA de atendimento.
 *
 * Quem precisa dessa pergunta usa esta função (ou `.eq("kind", "person")` na
 * consulta), nunca um dos dois valores sozinho —
 * `tests/unit/contato-tecnico-cerca-unica.test.ts` cobra.
 */
export function ehContatoTecnico(kind: string | null | undefined): boolean {
  return kind === "whatsapp_group" || kind === "otis";
}
