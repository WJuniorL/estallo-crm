/**
 * OS DOIS E-MAILS DO TESTE GRÁTIS (acabando e acabou) SÃO FOLLOW-UP, NÃO AVISO.
 *
 * Pedido do dono (24/12/2026): quem está no teste ainda não é cliente, então a
 * mensagem conversa, lembra a dor de vender pelo WhatsApp sem CRM e chama para
 * continuar, com o WhatsApp da equipe à mão. A Central do aplicativo continua com
 * a frase curta de `avisos.ts`; só o e-mail muda.
 *
 * A dor é descrita, nunca medida: aqui não entra número de venda perdida nem
 * promessa de resultado que o produto não possa provar.
 */
import { traduzir } from "@/lib/i18n/dicionario";
import type { Idioma } from "@/lib/i18n/idiomas";

export type MomentoDoTeste = "acabando" | "acabou";

export interface FollowUpDoTeste {
  readonly assunto: string;
  readonly saudacao: string;
  readonly abertura: string;
  /** O prazo e o que acontece depois dele. Só existe quando o teste já acabou. */
  readonly prazo: string | null;
  readonly antesDasDores: string;
  readonly dores: readonly string[];
  readonly virada: string;
  readonly convite: string;
  readonly botao: string;
  readonly duvida: string;
  readonly botaoDoWhatsapp: string;
  /** Já vem escrita quando a pessoa abre a conversa. */
  readonly mensagemNoWhatsapp: string;
  readonly assinatura: string;
}

export function followUpDoTeste(
  momento: MomentoDoTeste,
  o: { dia: string; nome: string | null; marca: string; idioma: Idioma },
): FollowUpDoTeste {
  const t = (texto: string) =>
    // Função no lugar do valor: um nome com `$&` não pode virar padrão de substituição.
    traduzir(texto, o.idioma).replace("{data}", () => o.dia).replace("{marca}", () => o.marca).replace("{nome}", () => o.nome ?? "");
  const comum = {
    saudacao: o.nome ? t("Oi, {nome}!") : t("Oi!"),
    assinatura: t("Equipe {marca}"),
  };

  if (momento === "acabando") {
    return {
      ...comum,
      assunto: t("Seu teste termina em {data}. Vamos continuar?"),
      abertura: t("Seu teste grátis do {marca} está quase no fim. Antes que ele acabe, uma pergunta: como vai ficar o seu atendimento depois do dia {data}?"),
      prazo: null,
      antesDasDores: t("Quem vende pelo WhatsApp sem um CRM conhece bem esta rotina:"),
      dores: [
        t("O cliente pede o preço, a conversa desce na lista e ninguém volta a responder."),
        t("O histórico fica no celular de cada vendedor. Quando ele falta ou sai da empresa, a informação vai junto."),
        t("O mês fecha e você não sabe quantas vendas ficaram em aberto, nem por quê."),
      ],
      virada: t("No {marca}, a conversa, o histórico e a etapa de cada venda ficam no mesmo lugar, à vista de toda a equipe."),
      convite: t("Você já começou. Escolha um plano até {data} e siga de onde parou, sem interromper o atendimento."),
      botao: t("Continuar com o {marca}"),
      duvida: t("Ficou alguma dúvida sobre os planos ou sobre como usar? Chame a nossa equipe no WhatsApp."),
      botaoDoWhatsapp: t("Tirar dúvidas no WhatsApp"),
      mensagemNoWhatsapp: t("Oi! Estou no teste grátis do {marca} e quero tirar uma dúvida."),
    };
  }
  return {
    ...comum,
    assunto: t("Seu teste acabou, mas ainda dá tempo de continuar"),
    abertura: t("Seu teste grátis do {marca} acabou em {data}, e a gente não queria que a sua equipe voltasse para o jeito antigo."),
    prazo: t("Você tem cinco dias corridos para escolher um plano e continuar operando. Depois desse prazo, os dados ficam disponíveis para consulta e os canais são desconectados."),
    antesDasDores: t("Sem o CRM, é isto que costuma voltar:"),
    dores: [
      t("Cliente sem resposta, perdido no meio de dezenas de conversas."),
      t("Venda que esfria porque ninguém lembrou de retomar o contato."),
      t("Você perguntando a cada vendedor em que pé está cada negociação."),
    ],
    virada: t("Cada conversa esquecida é uma venda que pode ir para o concorrente."),
    convite: t("Suas conversas, seus clientes e o seu funil continuam no sistema. Escolha um plano e retome agora, sem começar do zero."),
    botao: t("Quero continuar"),
    duvida: t("Algo no teste não saiu como você esperava, ou ficou dúvida sobre qual plano escolher? Conte para a nossa equipe no WhatsApp."),
    botaoDoWhatsapp: t("Falar com a equipe no WhatsApp"),
    mensagemNoWhatsapp: t("Oi! Meu teste grátis do {marca} acabou e quero falar com a equipe."),
  };
}
