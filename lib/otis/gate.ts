/**
 * O gate de Otis Coins: esta chamada de IA cabe no saldo? Decisão pura; quem lê
 * o banco e executa o veredito é `aplicarOrcamento` (`run-model-call.ts`).
 *
 * Toda dúvida segue: saldo desconhecido (organização isenta ou leitura falha)
 * nunca bloqueia.
 */
import { PURPOSES_ISENTOS } from "../agent-engine/edge/llm/orcamento";

import { coinsDaChamada } from "./precos";

export type ChaveDeCoins = "off" | "avisar" | "bloquear";

/** $1 organização, $2 job (ou null), $3 purpose. Sem linha = isenta. */
export const SQL_SALDO_DE_COINS = `
  select s.franquia_coins + s.recarga_coins as saldo,
         exists (select 1 from llm_calls c
                  where c.organization_id = $1 and c.job_id = $2::uuid
                    and c.purpose = $3 and c.coins > 0) as ja_cobrada
    from otis_saldos s
   where s.organization_id = $1`;

/** `OTIS_COINS_ENFORCEMENT` cru. Vazio ou desconhecido vale `avisar`: erro de digitação não cala ninguém. */
export function chaveDeCoins(bruto: string | undefined): ChaveDeCoins {
  const v = bruto?.trim().toLowerCase();
  return v === "off" || v === "bloquear" ? v : "avisar";
}

/** Falso = nem vale consultar o saldo. */
export function cobraCoins(purpose: string): boolean {
  return coinsDaChamada(purpose) > 0 && !(PURPOSES_ISENTOS as readonly string[]).includes(purpose);
}

export function decidirSaldoDeCoins(e: {
  chave: ChaveDeCoins;
  purpose: string;
  /** Franquia + recarga. `null` = organização sem linha em `otis_saldos` (isenta). */
  saldo: number | null;
  /** Este job já pagou por esta operação: retry e correção não cobram, então não barram. */
  jaCobrada?: boolean;
}): "seguir" | "avisar" | "bloquear" {
  if (e.chave === "off" || !cobraCoins(e.purpose) || e.jaCobrada || e.saldo === null) return "seguir";
  return e.saldo >= coinsDaChamada(e.purpose) ? "seguir" : e.chave;
}
