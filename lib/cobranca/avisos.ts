/**
 * AS FRASES DA RÉGUA (spec da cobrança do revendedor §7d). Uma frase por aviso,
 * no idioma da EMPRESA e com a data no FUSO dela. A mesma frase vai para a
 * Central (gravada como veio: a tela não passa título de aviso por t()) e para
 * o e-mail. Sem jargão: quem lê é o dono de uma loja, não um contador.
 */
import type { OrigemDaDivida } from "@/lib/cobranca/regua";
import type { MomentoDoTeste } from "@/lib/cobranca/follow-up-do-teste";
import type { AvisoDaRegua } from "@/lib/cobranca/vocabulario";
import { traduzir } from "@/lib/i18n/dicionario";
import type { Idioma } from "@/lib/i18n/idiomas";

export type AssuntoDoAviso = AvisoDaRegua | "liberada";

export interface TextoDoAviso {
  readonly titulo: string;
  readonly corpo: string;
  readonly severidade: "info" | "warn" | "critical";
  /** Teste grátis: o e-mail sai como follow-up (`follow-up-do-teste.ts`); a Central fica com título e corpo. */
  readonly followUp?: { readonly momento: MomentoDoTeste; readonly dia: string };
}

const FUSO_PADRAO = "America/Sao_Paulo";

/** "05/10" no fuso da empresa. Fuso ilegível gravado na org cai no padrão (RangeError do Intl). */
export function diaEMes(data: Date, idioma: Idioma, fuso: string | null): string {
  // O es do Intl ignora o "2-digit" do dia ("5/10"); o zero à esquerda é nosso.
  const formatar = (tz: string) => {
    const partes = new Intl.DateTimeFormat(idioma, { day: "2-digit", month: "2-digit", timeZone: tz }).formatToParts(data);
    const de = (tipo: string) => (partes.find((p) => p.type === tipo)?.value ?? "").padStart(2, "0");
    return `${de("day")}/${de("month")}`;
  };
  try {
    return formatar(fuso ?? FUSO_PADRAO);
  } catch {
    // ponytail: fuso inválido na coluna da org; o dia no fuso padrão é melhor que nenhum aviso.
    return formatar(FUSO_PADRAO);
  }
}

export function textoDoAviso(
  assunto: AssuntoDoAviso,
  o: { data: Date | null; origem: OrigemDaDivida; idioma: Idioma; fuso: string | null },
): TextoDoAviso {
  const t = (texto: string) => traduzir(texto, o.idioma);
  const dia = o.data === null ? "" : diaEMes(o.data, o.idioma, o.fuso);
  const comData = (texto: string) => t(texto).replace("{data}", dia);
  switch (assunto) {
    case "trial_acabando":
      return {
        titulo: comData("Seu teste grátis termina em {data}"),
        corpo: t("Assine em Plano e cobrança para continuar usando sem interrupção."),
        severidade: "info",
        followUp: { momento: "acabando", dia },
      };
    case "venceu":
      if (o.origem === "cancelamento") {
        return {
          titulo: comData("Seu período pago terminou em {data}"),
          corpo: t("Contrate um plano dentro de cinco dias corridos para continuar operando. Depois desse prazo, os dados ficam disponíveis para consulta e os canais são desconectados."),
          severidade: "warn",
        };
      }
      return o.origem === "teste"
        ? {
            titulo: comData("Seu teste grátis acabou em {data}"),
            corpo: t("Contrate um plano dentro de cinco dias corridos para continuar operando. Depois desse prazo, os dados ficam disponíveis para consulta e os canais são desconectados."),
            severidade: "warn",
            followUp: { momento: "acabou", dia },
          }
        : {
            titulo: comData("Não identificamos o pagamento de {data}"),
            corpo: t("Renove dentro de cinco dias corridos após o vencimento. Se o pagamento não for confirmado, os dados ficam disponíveis para consulta e os canais são desconectados."),
            severidade: "warn",
          };
    case "suspende_em_breve":
      return {
        titulo: comData("Sua conta ficará em modo somente leitura em {data}"),
        corpo: t(
          o.origem === "cancelamento"
            ? "Você cancelou a assinatura. Contrate um plano para continuar operando e manter os canais conectados."
            : "Se o pagamento não for confirmado até lá, os canais serão desconectados. Seus dados continuam disponíveis para consulta.",
        ),
        severidade: "critical",
      };
    case "suspensa":
      return {
        titulo: t("Seu plano está expirado"),
        corpo: t("Seus dados continuam disponíveis para consulta. Renove para voltar a operar e reconectar os canais."),
        severidade: "critical",
      };
    case "liberada":
      return {
        titulo: t("Sua conta foi liberada"),
        corpo: t("Recebemos o pagamento e a conta já pode operar. Acesse Conexões para reconectar os canais."),
        severidade: "info",
      };
  }
}
