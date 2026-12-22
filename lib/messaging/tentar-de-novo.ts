/**
 * Quando uma mensagem que falhou pode ser enviada DE NOVO — uma regra, dois lados.
 *
 * A tela só oferece "Tentar novamente" a quem passa por aqui, e o envio
 * (`sendMessageHandler`) confere a MESMA função antes de gravar a nova linha: o
 * botão nunca é a única barreira contra enviar em dobro.
 *
 * O que fica de fora, e por quê:
 *  - `external_id` preenchido: o canal ACEITOU a mensagem. Pode ter chegado ao
 *    cliente; reenviar seria duplicar.
 *  - `send_timeout`: o `recover-stuck-messages` marcou como falha um envio que
 *    ficou sem confirmação por 5 min — pode ter saído. A doutrina da casa é
 *    "não reenvia: envio em dobro é pior que não-envio".
 *  - Modelo (`template`): os valores dos campos não ficam gravados na linha.
 *  - Não digitada por pessoa (IA, automação): essas têm dono próprio (o motor).
 */
export const CODIGOS_SEM_REENVIO: readonly string[] = ["send_timeout"];

export interface MensagemParaReenvio {
  direction: string;
  status: string;
  external_id: string | null;
  error_code: string | null;
  sent_via: string;
  type: string;
}

export function mensagemPodeSerReenviada(m: MensagemParaReenvio): boolean {
  return (
    m.direction === "outbound" &&
    m.status === "failed" &&
    m.external_id === null &&
    !CODIGOS_SEM_REENVIO.includes(m.error_code ?? "") &&
    m.sent_via === "user" &&
    m.type !== "template"
  );
}
