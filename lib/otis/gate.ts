/**
 * O gate de Otis Coins: esta chamada de IA cabe no saldo? Decisão pura; quem lê
 * o banco e executa o veredito é `aplicarOrcamento` (`run-model-call.ts`).
 *
 * Toda dúvida segue: saldo desconhecido (organização isenta ou leitura falha)
 * nunca bloqueia.
 */
import { PURPOSES_ISENTOS } from "../agent-engine/edge/llm/orcamento";

import { numeroDoAmbiente } from "./knobs";
import { coinsDaChamada } from "./precos";

export type ChaveDeCoins = "off" | "avisar" | "bloquear";

/** $1 organização, $2 job ou pergunta ao Otis (ou null), $3 purpose. Sem linha = isenta. */
export const SQL_SALDO_DE_COINS = `
  select s.franquia_coins + s.recarga_coins as saldo,
         exists (select 1 from llm_calls c
                  where c.organization_id = $1
                    and (c.job_id = $2::uuid or c.otis_pergunta_id = $2::uuid)
                    and c.purpose = $3 and c.coins > 0) as ja_cobrada
    from otis_saldos s
   where s.organization_id = $1`;

/** `OTIS_COINS_ENFORCEMENT` cru. Vazio ou desconhecido vale `avisar`: erro de digitação não cala ninguém. */
export function chaveDeCoins(bruto: string | undefined): ChaveDeCoins {
  const v = bruto?.trim().toLowerCase();
  return v === "off" || v === "bloquear" ? v : "avisar";
}

/** O interruptor está em `bloquear`? Fora dele nada é recusado nem desligado. */
export function coinsBloqueiam(): boolean {
  return chaveDeCoins(process.env.OTIS_COINS_ENFORCEMENT) === "bloquear";
}

/**
 * Desliga o automático desta conversa por falta de saldo. Quem decide e escreve
 * é `fn_otis_silenciar` (migration 0731): saldo que cobre, organização isenta,
 * conversa já marcada ou de humano devolvem `false` sem escrever nada.
 */
export async function silenciarSemCoins(
  db: { query(text: string, values: unknown[]): Promise<{ rows: unknown[] }> },
  organizationId: string,
  conversationId: string,
): Promise<boolean> {
  if (!coinsBloqueiam()) return false;
  const { rows } = await db.query("select fn_otis_silenciar($1, $2) as silenciou", [organizationId, conversationId]);
  return (rows[0] as { silenciou?: boolean } | undefined)?.silenciou === true;
}

/**
 * Teto anti-loop em coins: por conversa em 24 h (500 = 100 respostas ao mesmo
 * contato num dia) e por organização por hora (3000 = 600 respostas numa hora).
 * `0` desliga o teto.
 */
export const ANTI_LOOP_PADRAO = { conversa24h: 500, orgHora: 3000 } as const;

/**
 * Desliga o automático desta conversa quando o consumo passa do teto. Vale em
 * qualquer `OTIS_COINS_ENFORCEMENT` e para organização isenta: o interruptor
 * decide se o CLIENTE é cobrado pelo saldo; um laço (dois robôs conversando)
 * gasta o dinheiro da plataforma nos três modos. Quem decide e escreve é
 * `fn_otis_anti_loop` (migration 0736).
 */
export async function silenciarPorAntiLoop(
  db: { query(text: string, values: unknown[]): Promise<{ rows: unknown[] }> },
  organizationId: string,
  conversationId: string,
): Promise<boolean> {
  const conversa = Math.round(numeroDoAmbiente("OTIS_ANTILOOP_COINS_CONVERSA_24H", ANTI_LOOP_PADRAO.conversa24h));
  const orgHora = Math.round(numeroDoAmbiente("OTIS_ANTILOOP_COINS_ORG_HORA", ANTI_LOOP_PADRAO.orgHora));
  if (conversa === 0 && orgHora === 0) return false;
  const { rows } = await db.query("select fn_otis_anti_loop($1, $2, $3, $4) as silenciou", [
    organizationId,
    conversationId,
    conversa,
    orgHora,
  ]);
  return (rows[0] as { silenciou?: boolean } | undefined)?.silenciou === true;
}

/**
 * As chamadas cobradas que a máquina dispara sozinha para um contato. A ajuda
 * pedida por uma pessoa (sugestão, proposta, pergunta ao Otis) fica de fora: é
 * com ela que se atende a conversa que o teto desligou.
 */
const PURPOSES_DO_ANTI_LOOP: readonly string[] = [
  "agent_turn",
  "bot_respond",
  "followup_classify",
  "followup_extract",
  "followup_decide_timing",
  "automation_ai_message",
];

/**
 * Esta chamada deve ser recusada pelo teto anti-loop? Desliga a conversa do
 * contato se ela estourou agora; a que já está desligada por isso segue
 * recusada até uma pessoa devolver (follow-up e automação não olham o silêncio).
 */
export async function barradaPeloAntiLoop(
  db: Parameters<typeof silenciarPorAntiLoop>[0],
  e: { organizationId: string; contactId: string | null | undefined; purpose: string },
): Promise<boolean> {
  if (!e.contactId || !PURPOSES_DO_ANTI_LOOP.includes(e.purpose)) return false;
  const { rows } = await db.query(
    `select id, coalesce(bot_silenced_until = 'infinity' and last_handoff_reason = 'limite_anti_loop', false) as calada
       from conversations
      where organization_id = $1 and contact_id = $2 and not is_group
      order by last_inbound_at desc nulls last
      limit 1`,
    [e.organizationId, e.contactId],
  );
  const conversa = rows[0] as { id: string; calada: boolean } | undefined;
  if (!conversa) return false;
  return conversa.calada === true || silenciarPorAntiLoop(db, e.organizationId, conversa.id);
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
