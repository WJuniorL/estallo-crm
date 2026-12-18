/**
 * O CONSUMIDOR DE `cobranca.troca_sinal`: o aviso da Stripe só acorda. Quem decide
 * é a RELEITURA da sessão na API (paga, desta empresa, no mesmo modo da chave e no
 * valor que o servidor registrou ao criá-la), e a troca vale uma vez por sessão
 * (`fn_cobranca_aplicar_troca_paga`). Um sinal forjado via `emit_event` não troca
 * plano nenhum que não tenha sido pago.
 *
 * Com assinatura viva no provedor, o preço da PRÓXIMA fatura sobe junto
 * (`trocarPlano`, sem proração: a diferença deste período já foi paga aqui). Esse
 * passo vem ANTES da gravação e é idempotente, então a nova tentativa do dreno
 * (erro → backoff) é segura.
 */
import { audit } from "@/lib/audit";
import { adaptador, adaptadorStripe, modoDoProvedor } from "@/lib/cobranca/provedores";
import { ErroDoProvedor } from "@/lib/cobranca/provedores/contrato";
import { TIPO_DA_TROCA, type SessaoDeRecarga } from "@/lib/cobranca/provedores/stripe";
import type { EventHandler, EventRow, HandlerResult } from "@/lib/event-log/dispatcher";
import { logger } from "@/lib/logger";
import { createAdminClient } from "@/lib/supabase/admin";

const CONSUMER_KEY = "cobranca.troca";
const ESPERA_PELO_DONO_MS = 3_600_000;

const resultado = (status: HandlerResult["status"], detail?: string): HandlerResult => ({
  consumer_key: CONSUMER_KEY,
  status,
  detail,
});

async function handle(row: EventRow): Promise<HandlerResult> {
  const sessaoId = row.payload.sessao_id;
  if (typeof sessaoId !== "string" || !sessaoId.startsWith("cs_"))
    return resultado("skipped", "sem_sessao");

  let sessao: SessaoDeRecarga;
  try {
    sessao = await adaptadorStripe().lerRecarga(sessaoId);
  } catch (e) {
    if (!(e instanceof ErroDoProvedor)) throw e;
    if (e.status === 404) return resultado("skipped", "sessao_inexistente");
    if (e.transitorio) return resultado("error", `leitura da sessão falhou: ${e.codigo}`);
    // Chave quebrada: há dinheiro pago esperando. `retry` não gasta tentativa.
    logger.error("cobranca.troca_nao_lida", {
      organization_id: row.organization_id,
      codigo: e.codigo,
    });
    return {
      ...resultado("retry", e.codigo),
      retry_at: new Date(Date.now() + ESPERA_PELO_DONO_MS).toISOString(),
    };
  }

  const m = sessao.metadata ?? {};
  if (
    sessao.mode !== "payment" ||
    m.tipo !== TIPO_DA_TROCA ||
    m.organization_id !== row.organization_id
  ) {
    logger.warn("cobranca.troca_sessao_alheia", { organization_id: row.organization_id });
    return resultado("skipped", "sessao_alheia");
  }
  if (sessao.livemode !== ((await modoDoProvedor("stripe")) === "producao")) {
    logger.warn("cobranca.troca_modo_divergente", { organization_id: row.organization_id });
    return resultado("skipped", "modo_divergente");
  }
  // Pix e boleto concluem o checkout antes de pagar: o aviso de confirmação vem depois.
  if (sessao.payment_status !== "paid") return resultado("skipped", "nao_paga");

  const admin = createAdminClient();
  const { data: troca, error: erroDaTroca } = await admin
    .from("cobranca_trocas_de_plano")
    .select("plano_origem_id, plano_destino_id, valor_cents, estado")
    .eq("organization_id", row.organization_id)
    .eq("sessao_id", sessaoId)
    .maybeSingle();
  if (erroDaTroca)
    return resultado("error", `leitura da troca falhou: ${erroDaTroca.code ?? "sem_codigo"}`);
  if (!troca) return resultado("skipped", "troca_desconhecida");
  const t = troca as {
    plano_origem_id: string;
    plano_destino_id: string;
    valor_cents: number;
    estado: string;
  };
  if (t.estado === "aplicada") return resultado("ok", "ja_aplicada");

  // O que o servidor vendeu NESTA sessão: a linha que ele gravou, conferida com o que a Stripe cobrou.
  if (
    sessao.amount_total !== t.valor_cents ||
    sessao.currency !== "brl" ||
    m.plano_destino_id !== t.plano_destino_id
  ) {
    logger.error("cobranca.troca_valor_divergente", {
      organization_id: row.organization_id,
      sessao_id: sessaoId,
    });
    return resultado("error", "valor pago diverge do registrado na troca");
  }

  const { data: assinatura, error: erroDaAssinatura } = await admin
    .from("cobranca_assinaturas")
    .select("provedor, provedor_assinatura_id")
    .eq("organization_id", row.organization_id)
    .maybeSingle();
  if (erroDaAssinatura)
    return resultado(
      "error",
      `leitura da assinatura falhou: ${erroDaAssinatura.code ?? "sem_codigo"}`,
    );
  const a = assinatura as {
    provedor: "stripe" | null;
    provedor_assinatura_id: string | null;
  } | null;

  if (a?.provedor && a.provedor_assinatura_id) {
    const { data: destino, error } = await admin
      .from("cobranca_planos")
      .select("id, nome, preco_cents, intervalo")
      .eq("id", t.plano_destino_id)
      .maybeSingle();
    if (error || !destino) return resultado("error", "plano de destino ilegível");
    const d = destino as {
      id: string;
      nome: string;
      preco_cents: number;
      intervalo: "mes" | "semestre" | "ano";
    };
    try {
      await adaptador(a.provedor).trocarPlano({
        assinaturaRef: a.provedor_assinatura_id,
        plano: { id: d.id, nome: d.nome, precoCents: d.preco_cents, intervalo: d.intervalo },
      });
    } catch (e) {
      if (!(e instanceof ErroDoProvedor)) throw e;
      logger.error("cobranca.troca_preco_nao_subiu", {
        organization_id: row.organization_id,
        codigo: e.codigo,
      });
      // Pago e não aplicado: tenta de novo (o preço da próxima fatura tem de subir junto).
      return resultado("error", `preço no provedor não subiu: ${e.codigo}`);
    }
  }

  const { data: aplicada, error } = await admin.rpc("fn_cobranca_aplicar_troca_paga", {
    p_org: row.organization_id,
    p_sessao: sessaoId,
  });
  if (error) return resultado("error", `aplicação falhou: ${error.code ?? "sem_codigo"}`);
  if (aplicada === "ja_aplicada") return resultado("ok", "ja_aplicada");
  if (aplicada !== "aplicada") {
    logger.error("cobranca.troca_nao_aplicada", {
      organization_id: row.organization_id,
      motivo: String(aplicada),
    });
    return resultado("skipped", String(aplicada));
  }
  void audit({
    action: "cobranca.plano_trocado",
    actorUserId: null,
    organizationId: row.organization_id,
    bypassedRls: true,
    resourceType: "cobranca_assinatura",
    resourceId: row.organization_id,
    metadata: {
      de: t.plano_origem_id,
      para: t.plano_destino_id,
      quando: "pago",
      valor_cents: t.valor_cents,
      sessao_id: sessaoId,
    },
  });
  return resultado("ok", "aplicada");
}

export const trocaPagaSinalHandler: EventHandler = {
  key: CONSUMER_KEY,
  // Quem pagou recebe, mesmo que a empresa tenha sido suspensa depois.
  naOrgParada: "roda",
  events: ["cobranca.troca_sinal"],
  handle,
};
