/**
 * O CONSUMIDOR DE `otis.recarga_sinal`: o aviso da Stripe só acorda. Quem decide
 * é a RELEITURA da sessão na API (paga, desta empresa, no mesmo modo da chave e
 * no valor que o servidor registrou ao criá-la), e o crédito é uma vez por sessão (`fn_otis_creditar_recarga`).
 * Um sinal forjado via `emit_event` não credita nada que não tenha sido pago.
 *
 * Estorno ou reembolso na Stripe NÃO retira coins: o reembolso aparece na Visão
 * geral da cobrança e o ajuste é manual.
 */
import { audit } from "@/lib/audit";
import { adaptadorStripe, modoDoProvedor } from "@/lib/cobranca/provedores";
import { ErroDoProvedor } from "@/lib/cobranca/provedores/contrato";
import { TIPO_DA_RECARGA, type SessaoDeRecarga } from "@/lib/cobranca/provedores/stripe";
import type { EventHandler, EventRow, HandlerResult } from "@/lib/event-log/dispatcher";
import { logger } from "@/lib/logger";
import { createAdminClient } from "@/lib/supabase/admin";

const CONSUMER_KEY = "otis.recarga";
const ESPERA_PELO_DONO_MS = 3_600_000;

const resultado = (status: HandlerResult["status"], detail?: string): HandlerResult => ({
  consumer_key: CONSUMER_KEY,
  status,
  detail,
});

async function handle(row: EventRow): Promise<HandlerResult> {
  const sessaoId = row.payload.sessao_id;
  if (typeof sessaoId !== "string" || !sessaoId.startsWith("cs_")) return resultado("skipped", "sem_sessao");

  let sessao: SessaoDeRecarga;
  try {
    sessao = await adaptadorStripe().lerRecarga(sessaoId);
  } catch (e) {
    if (!(e instanceof ErroDoProvedor)) throw e;
    if (e.status === 404) return resultado("skipped", "sessao_inexistente");
    if (e.transitorio) return resultado("error", `leitura da sessão falhou: ${e.codigo}`);
    // Chave quebrada: há dinheiro pago esperando. `retry` não gasta tentativa,
    // então o crédito sai quando quem administra consertar a chave.
    logger.error("otis.recarga_nao_lida", { organization_id: row.organization_id, codigo: e.codigo });
    return { ...resultado("retry", e.codigo), retry_at: new Date(Date.now() + ESPERA_PELO_DONO_MS).toISOString() };
  }

  const m = sessao.metadata ?? {};
  if (sessao.mode !== "payment" || m.tipo !== TIPO_DA_RECARGA || m.organization_id !== row.organization_id) {
    logger.warn("otis.recarga_sessao_alheia", { organization_id: row.organization_id });
    return resultado("skipped", "sessao_alheia");
  }
  // Sessão de teste com a chave real conectada (ou o contrário) não vale coins.
  if (sessao.livemode !== ((await modoDoProvedor("stripe")) === "producao")) {
    logger.warn("otis.recarga_modo_divergente", { organization_id: row.organization_id });
    return resultado("skipped", "modo_divergente");
  }
  // Pix e boleto concluem o checkout antes de pagar: o aviso de confirmação vem depois.
  if (sessao.payment_status !== "paid") return resultado("skipped", "nao_paga");

  // O que o servidor vendeu NESTA sessão (metadata relida), nunca a tabela de hoje.
  const coins = Number(m.coins);
  const valorCents = Number(m.valor_cents);
  if (!Number.isSafeInteger(coins) || coins <= 0 || sessao.amount_total !== valorCents || sessao.currency !== "brl") {
    logger.error("otis.recarga_valor_divergente", { organization_id: row.organization_id, sessao_id: sessaoId });
    return resultado("error", "valor pago diverge do registrado na sessão");
  }

  const { data, error } = await createAdminClient().rpc("fn_otis_creditar_recarga", {
    p_org: row.organization_id,
    p_sessao: sessaoId,
    p_coins: coins,
    p_valor_cents: valorCents,
  });
  if (error) return resultado("error", `crédito falhou: ${error.code ?? "sem_codigo"}`);
  if (data !== true) return resultado("ok", "ja_creditada");
  void audit({
    action: "otis.recarga_creditada",
    actorUserId: null,
    organizationId: row.organization_id,
    bypassedRls: true,
    resourceType: "otis_saldo",
    resourceId: row.organization_id,
    metadata: { pacote: m.pacote ?? null, coins, valor_cents: valorCents, sessao_id: sessaoId },
  });
  return resultado("ok", "creditada");
}

export const recargaSinalHandler: EventHandler = {
  key: CONSUMER_KEY,
  // Quem pagou recebe, mesmo que a empresa tenha sido suspensa depois.
  naOrgParada: "roda",
  events: ["otis.recarga_sinal"],
  handle,
};
