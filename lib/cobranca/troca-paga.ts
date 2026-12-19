/**
 * O LINK QUE PAGA A DIFERENÇA de uma troca de plano para cima.
 *
 * `trocarPlanoDaOrg` decide que a troca depende de pagamento e calcula o valor;
 * aqui nasce a sessão de pagamento (Stripe, pagamento único) e a linha em
 * `cobranca_trocas_de_plano`. NADA muda no plano da empresa: quem aplica é o
 * aviso do pagamento (`troca-paga.handler.ts`), depois de reler a sessão.
 *
 * Mesmo molde do checkout de recarga de Otis Coins: reserva curta por
 * compare-and-set (o índice único de "uma aberta por empresa"), e o link ainda
 * aberto da MESMA troca é devolvido de novo.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { ErroDoProvedor, type PlanoParaProvedor } from "@/lib/cobranca/provedores/contrato";
import { adaptadorStripe, modoDoProvedor } from "@/lib/cobranca/provedores";
import { recusaDoProvedor } from "@/lib/cobranca/falhas";
import { urlDoPainelDaEmpresa } from "@/lib/cobranca/url";
import { recargaLiberada } from "@/lib/otis/pacotes";
import { logger } from "@/lib/logger";

const RESERVA_MS = 2 * 60_000;

type Stripe = ReturnType<typeof adaptadorStripe>;

export interface PedidoDeTroca {
  orgId: string;
  quem: { email: string; is_platform_admin: boolean; platform_admin_scope?: string | null };
  origem: PlanoParaProvedor & { preco_cents?: number };
  destino: PlanoParaProvedor;
  diferencaCents: number;
  chaveIdempotencia: string;
}

export type ResultadoDoLink =
  | { ok: true; url: string; diferencaCents: number }
  | { ok: false; status: number; code: string; message: string };

interface LinhaAberta {
  id: string;
  plano_destino_id: string;
  valor_cents: number;
  sessao_id: string | null;
  url: string | null;
  expira_em: string;
}

const recusa = (status: number, code: string, message: string): ResultadoDoLink => ({
  ok: false,
  status,
  code,
  message,
});

export async function abrirCheckoutDaTroca(
  admin: SupabaseClient,
  p: PedidoDeTroca,
  deps: { stripe?: Stripe; agora?: () => Date } = {},
): Promise<ResultadoDoLink> {
  const agora = (deps.agora ?? (() => new Date()))();
  const modo = await modoDoProvedor("stripe");
  if (!modo)
    return recusa(
      409,
      "provedor_nao_conectado",
      "O pagamento ainda não está disponível. Fale com a Estallo para mudar de plano.",
    );
  if (!recargaLiberada(modo, p.quem))
    return recusa(
      403,
      "troca_indisponivel",
      "A troca de plano pelo sistema ainda não está disponível. Fale com a Estallo.",
    );

  const stripe = deps.stripe ?? adaptadorStripe();
  const { data: lida, error: erroDeLeitura } = await admin
    .from("cobranca_trocas_de_plano")
    .select("id, plano_destino_id, valor_cents, sessao_id, url, expira_em")
    .eq("organization_id", p.orgId)
    .eq("estado", "aberta")
    .maybeSingle();
  if (erroDeLeitura) return recusa(500, "internal_error", "Não foi possível preparar o pagamento.");
  const aberta = lida as LinhaAberta | null;
  const emPreparo = () =>
    recusa(
      409,
      "checkout_em_preparo",
      "Já estamos gerando o seu link de pagamento. Aguarde alguns segundos.",
    );

  let reservaId: string | null = null;
  try {
    if (aberta) {
      const viva = Date.parse(aberta.expira_em) > agora.getTime();
      if (viva && !aberta.url) return emPreparo();
      const mesma =
        aberta.plano_destino_id === p.destino.id && aberta.valor_cents === p.diferencaCents;
      if (viva && mesma && aberta.url && aberta.sessao_id) {
        // Só reusa link que a Stripe ainda aceita: pago ou expirado gera outro.
        if ((await stripe.lerRecarga(aberta.sessao_id)).status === "open")
          return { ok: true, url: aberta.url, diferencaCents: aberta.valor_cents };
      }
      // Troca diferente (ou link morto): a sessão antiga morre no provedor ANTES de a linha sair
      // de `aberta`. Se a Stripe recusa expirar, ela já foi paga: o aviso dela aplica a troca.
      if (aberta.sessao_id) {
        try {
          await stripe.expirarSessao(aberta.sessao_id);
        } catch (e) {
          if (!(e instanceof ErroDoProvedor)) throw e;
          if (e.transitorio)
            return recusa(
              503,
              "provedor_indisponivel",
              "O provedor de pagamento não respondeu. Tente de novo.",
            );
          return recusa(
            409,
            "pagamento_em_confirmacao",
            "Há um pagamento de troca de plano em confirmação. Aguarde alguns instantes e recarregue a página.",
          );
        }
      }
      const { error } = await admin
        .from("cobranca_trocas_de_plano")
        .update({ estado: "expirada" })
        .eq("id", aberta.id)
        .eq("estado", "aberta");
      if (error) throw new Error(`troca: não consegui encerrar o link antigo (${error.code})`);
    }

    const { data: reserva, error: erroDaReserva } = await admin
      .from("cobranca_trocas_de_plano")
      .insert({
        organization_id: p.orgId,
        plano_origem_id: p.origem.id,
        plano_destino_id: p.destino.id,
        valor_cents: p.diferencaCents,
        expira_em: new Date(agora.getTime() + RESERVA_MS).toISOString(),
      })
      .select("id")
      .single();
    if (erroDaReserva?.code === "23505") return emPreparo();
    if (erroDaReserva || !reserva)
      throw new Error(`troca: reserva falhou (${erroDaReserva?.code ?? "sem_linha"})`);
    reservaId = (reserva as { id: string }).id;

    const { data: org, error: erroDaOrg } = await admin
      .from("organizations")
      .select("legal_name, display_name")
      .eq("id", p.orgId)
      .maybeSingle();
    if (erroDaOrg) throw new Error(`troca: empresa ilegível (${erroDaOrg.code})`);
    const nomes = org as { legal_name: string | null; display_name: string } | null;
    const { data: assin } = await admin
      .from("cobranca_assinaturas")
      .select("provedor, provedor_cliente_id")
      .eq("organization_id", p.orgId)
      .maybeSingle();
    const a = assin as { provedor: string | null; provedor_cliente_id: string | null } | null;
    const clienteRef =
      (a?.provedor === "stripe" ? a.provedor_cliente_id : null) ??
      (await stripe.garantirCliente({
        id: p.orgId,
        nome: nomes?.legal_name || nomes?.display_name || p.orgId,
        email: p.quem.email,
      }));

    const inicio = await stripe.iniciarTrocaDePlano({
      clienteRef,
      orgId: p.orgId,
      planoOrigem: p.origem,
      planoDestino: p.destino,
      valorCents: p.diferencaCents,
      urlDeVolta: urlDoPainelDaEmpresa(),
      chaveIdempotencia: p.chaveIdempotencia,
    });
    const { data: gravada, error } = await admin
      .from("cobranca_trocas_de_plano")
      .update({
        sessao_id: inicio.sessaoId,
        url: inicio.url,
        expira_em: inicio.expiraEm.toISOString(),
      })
      .eq("id", reservaId)
      .eq("estado", "aberta")
      .select("id")
      .maybeSingle();
    if (error || !gravada)
      throw new Error(`troca: link não gravado (${error?.code ?? "reserva_perdida"})`);
    return { ok: true, url: inicio.url, diferencaCents: p.diferencaCents };
  } catch (e) {
    // A reserva que não vira link sai de `aberta` agora, para a próxima tentativa não esperar o prazo dela.
    if (reservaId)
      await admin
        .from("cobranca_trocas_de_plano")
        .update({ estado: "expirada" })
        .eq("id", reservaId)
        .eq("estado", "aberta");
    if (e instanceof ErroDoProvedor) {
      const r = recusaDoProvedor(e);
      return recusa(r.status, r.code, r.message);
    }
    logger.error("cobranca.troca_checkout_falhou", {
      organization_id: p.orgId,
      erro: e instanceof Error ? e.message : "desconhecido",
    });
    return recusa(
      500,
      "internal_error",
      "Não foi possível gerar o link de pagamento. Tente de novo em instantes.",
    );
  }
}
