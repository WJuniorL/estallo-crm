import { format } from "date-fns";

import type { TaxaDaEtapa } from "@/lib/metrics/taxa-da-etapa";

/** As frases de medida da etapa (taxa histórica #1753 e tempo na etapa #2032) — texto puro, testável. */

/** "1 negócio", "4 negócios" — a tela recompõe a frase, então pluraliza como o servidor. */
export function contagemDeNegocios(
  n: number,
  t: (texto: string) => string = (texto) => texto,
): string {
  return `${n} ${n === 1 ? t("lead") : t("leads")}`;
}

/**
 * A frase da taxa histórica (issue #1753) — a CONTAGEM com a amostra à vista.
 *
 * Três formas, e as três são honestas com o que a conta sabe:
 *
 * - `total: 0` → «sem dados». NUNCA «0%»: zero porcento afirmaria «já
 *   passaram 20 e nenhum fechou», que é o oposto do silêncio — e é o número
 *   que a previsão usaria para derrubar a etapa para perto de perda.
 * - com amostra pequena → a fração aparece (é dado), mas o convite não: com 7
 *   casos, arredondar é chute com cara de regra (`MINIMO_DE_CASOS`).
 * - com amostra suficiente → a fração e a régua, para quem opera decidir.
 *
 * O `ganhos`/`total` sai daqui como frase, não como «40%» solto: toda medida
 * publicada vem com a amostra (doutrina `sistema-vivo`, §medida do propósito).
 */
export function fraseDaTaxa(
  taxa: TaxaDaEtapa,
  t: (texto: string) => string = (texto) => texto,
): string {
  if (taxa.total === 0 || taxa.percentual === null) {
    return t("Sem dados no período — nenhum lead encerrado passou por esta etapa.");
  }
  const passaram = `${contagemDeNegocios(taxa.total, t)} ${
    taxa.total === 1
      ? t("encerrado passou por esta etapa")
      : t("encerrados passaram por esta etapa")
  }`;
  const fechamento = `${taxa.ganhos} ${
    taxa.ganhos === 1 ? t("foi ganho") : t("foram ganhos")
  } (${taxa.percentual}%)`;
  const veredito = taxa.sugestao === null ? ` ${t("Poucos casos para sugerir.")}` : "";
  return `${passaram}; ${fechamento}.${veredito}`;
}

/**
 * A ORIGEM do número, sem a qual «39%» é um chute que ninguém consegue
 * contestar. Data numérica em vez de «12 meses»: o texto não envelhece quando
 * a janela muda por query string, e `dd/MM/yyyy` é o mesmo em pt e em es.
 */
export function periodoDaTaxa(
  inicio: string,
  fim: string,
  t: (texto: string) => string = (texto) => texto,
): string {
  return t("Período: de {inicio} a {fim}")
    .replace("{inicio}", format(new Date(inicio), "dd/MM/yyyy"))
    .replace("{fim}", format(new Date(fim), "dd/MM/yyyy"));
}

/**
 * A frase da ETAPA ATUAL (issue #2032) — quem está NA coluna AGORA, medido
 * pela ENTRADA do negócio na etapa (`crm_leads.stage_changed_at`, carimbada
 * pelo trigger da 0071, com `created_at` de reserva para quem não tem carimbo).
 *
 * Duas honestidades nesta frase:
 *
 * - `null` sem ninguém. Etapa vazia não ganha frase — «0 h» afirmaria que
 *   alguém acabou de entrar, que é o oposto do silêncio.
 * - A origem está ESCRITA junto, porque a taxa logo acima é de OUTRA
 *   população (quem passou pela etapa na janela de dias) e este número é de
 *   quem está aqui fora de qualquer janela. Sem as duas frases dizerem qual é
 *   qual, o leitor soma medida que não se soma.
 */
export function fraseDeTempoNaEtapa(
  linha: { quantidade: number; horas_mediana: number | null },
  t: (texto: string) => string = (texto) => texto,
): string | null {
  if (linha.quantidade === 0 || linha.horas_mediana === null) return null;
  const mediana = t("mediana de {horas} h desde a entrada (stage_changed_at)").replace(
    "{horas}",
    String(linha.horas_mediana),
  );
  return `${contagemDeNegocios(linha.quantidade, t)} ${t("nesta etapa agora")} — ${mediana}.`;
}
