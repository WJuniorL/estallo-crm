/**
 * Como o chip do topo de `/app` descreve o saldo de Otis Coins. Decisão pura:
 * quem lê o banco é `app/api/v1/otis/saldo`, quem desenha é `SaldoDeCoins`.
 *
 * Os dois limiares são os do resto do produto, e não números novos:
 * - `zerado`: o saldo não cobre uma resposta do agente — a mesma conta da faixa
 *   vermelha de `app/app/layout.tsx` (`coinsDaChamada("agent_turn")`);
 * - `baixo`: 20% ou menos do que o plano inclui no mês — o mesmo corte do
 *   trigger `fn_otis_avisar_saldo`, que abre o aviso na Central.
 */
import { coinsDaChamada } from "./precos";

export type EstadoDoSaldo = "normal" | "baixo" | "zerado";

export function estadoDoSaldo(saldo: number, franquiaConcedida: number): EstadoDoSaldo {
  if (saldo < coinsDaChamada("agent_turn")) return "zerado";
  if (saldo <= Math.floor(franquiaConcedida / 5)) return "baixo";
  return "normal";
}
