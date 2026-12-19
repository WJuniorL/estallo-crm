/**
 * A diferença que quem SOBE de plano paga na hora: a mesma conta que Stripe,
 * Paddle e os demais fazem na proração — (preço novo − preço atual) × a fração
 * do período pago que ainda falta. Quem sobe usa o plano maior só pelo tempo
 * que resta, e paga só por esse tempo; no próximo período o plano novo cobra cheio.
 *
 * Pura: o início do período sai do fim (`proximoVencimento` − meses do
 * intervalo), então vale para assinatura no provedor e para plano lançado à mão.
 * O mesmo cálculo roda no servidor (que cobra) e na tela (que mostra o valor).
 */
import { MESES_DO_INTERVALO } from "@/lib/cobranca/intervalo";
import type { Intervalo } from "@/lib/cobranca/vocabulario";

/** O menor valor cobrado por troca: abaixo disso falta menos de um dia, e a Stripe tem piso por cobrança. */
export const DIFERENCA_MINIMA_CENTS = 100;

export type Diferenca =
  | { ok: true; cents: number; fracaoRestante: number }
  | { ok: false; motivo: "sem_vencimento" | "pouco_tempo" | "plano_nao_e_maior" };

export function diferencaProporcional(p: {
  precoAtualCents: number;
  precoNovoCents: number;
  intervalo: Intervalo;
  proximoVencimento: Date | null;
  agora: Date;
}): Diferenca {
  if (p.precoNovoCents <= p.precoAtualCents) return { ok: false, motivo: "plano_nao_e_maior" };
  if (p.proximoVencimento === null) return { ok: false, motivo: "sem_vencimento" };
  const fim = p.proximoVencimento.getTime();
  const inicio = new Date(p.proximoVencimento);
  inicio.setUTCMonth(inicio.getUTCMonth() - MESES_DO_INTERVALO[p.intervalo]);
  const total = fim - inicio.getTime();
  const restante = Math.min(Math.max(fim - p.agora.getTime(), 0), total);
  const fracao = total > 0 ? restante / total : 0;
  const cents = Math.round((p.precoNovoCents - p.precoAtualCents) * fracao);
  return cents < DIFERENCA_MINIMA_CENTS
    ? { ok: false, motivo: "pouco_tempo" }
    : { ok: true, cents, fracaoRestante: fracao };
}
