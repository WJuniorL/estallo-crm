import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { audit } from "@/lib/audit";
import { adaptadorStripe, modoDoProvedor } from "@/lib/cobranca/provedores";
import { ErroDoProvedor } from "@/lib/cobranca/provedores/contrato";
import { TIPO_DA_RECARGA, type EstornoDeRecarga, type SessaoDeRecarga } from "@/lib/cobranca/provedores/stripe";

export interface RecargaParaEstorno {
  id: string;
  sessao_id: string;
  coins: number;
  valor_cents: number | null;
  usados: number;
  restantes: number;
  estado: "disponivel" | "reservado" | "confirmado" | "cancelado";
  criada_em: string;
}

export type EstadoDoEstorno =
  | "ausente" | "uso_excedido" | "reservado" | "confirmado" | "cancelado" | "ignorado" | "nao_estornavel";

const UUID = z.string().uuid();
const respostaDoBanco = z.object({
  estado: z.enum(["ausente", "uso_excedido", "reservado", "confirmado", "cancelado", "ignorado"]),
  tentativa: UUID.optional(),
  mudou: z.boolean().optional(),
  usados: z.number().optional(),
  retirados: z.number().optional(),
});

export async function carregarRecargasParaEstorno(
  admin: SupabaseClient,
  organizationId: string,
  filtro?: { coluna: "id" | "sessao_id"; valor: string },
) {
  const consulta = admin.rpc("fn_otis_recargas_para_estorno", { p_org: organizationId });
  if (filtro) consulta.eq(filtro.coluna, filtro.valor);
  const { data, error } = await consulta.order("criada_em", { ascending: false });
  if (error) throw new Error(`recargas_ilegiveis: ${error.code ?? "sem_codigo"}`);
  return (data ?? []) as RecargaParaEstorno[];
}

async function atualizarEstorno(
  admin: SupabaseClient,
  org: string,
  recarga: string,
  operacao: "reservar" | "confirmar" | "cancelar",
  extras: { referencia?: string; tentativa?: string } = {},
) {
  const { data, error } = await admin.rpc("fn_otis_estorno_da_recarga", {
    p_org: org,
    p_movimento: recarga,
    p_operacao: operacao,
    p_stripe_ref: extras.referencia ?? null,
    p_tentativa: extras.tentativa ?? null,
  });
  if (error) throw new Error(`estorno_nao_gravado: ${error.code ?? "sem_codigo"}`);
  return respostaDoBanco.parse(data);
}

async function validarSessao(sessao: SessaoDeRecarga, org: string): Promise<boolean> {
  return sessao.mode === "payment" && sessao.metadata?.tipo === TIPO_DA_RECARGA &&
    sessao.metadata.organization_id === org && sessao.payment_status === "paid" &&
    sessao.currency === "brl" && Boolean(sessao.payment_intent?.startsWith("pi_")) &&
    sessao.livemode === ((await modoDoProvedor("stripe")) === "producao");
}

async function aplicarDesfecho(
  admin: SupabaseClient, org: string, id: string, estorno: EstornoDeRecarga, ator: string | null,
): Promise<EstadoDoEstorno> {
  if (estorno.status === "failed" || estorno.status === "canceled") {
    const tentativa = UUID.safeParse(estorno.metadata?.otis_tentativa);
    if (!tentativa.success) return "ignorado";
    return (await atualizarEstorno(admin, org, id, "cancelar", { tentativa: tentativa.data })).estado;
  }
  if (estorno.status !== "succeeded") return "reservado";
  const efeito = await atualizarEstorno(admin, org, id, "confirmar", { referencia: estorno.id });
  if (efeito.mudou) {
    await audit({
      action: "otis.estorno_confirmado", actorUserId: ator, organizationId: org,
      actingAsPlatformAdmin: ator !== null, bypassedRls: true, resourceType: "otis_recarga", resourceId: id,
      metadata: { referencia: estorno.id, usados: efeito.usados, retirados: efeito.retirados, valor_cents: estorno.amount },
    });
  }
  return efeito.estado;
}

export async function solicitarEstornoOtis(
  admin: SupabaseClient, org: string, id: string, ator: string,
): Promise<EstadoDoEstorno> {
  const [compra] = await carregarRecargasParaEstorno(admin, org, { coluna: "id", valor: id });
  if (!compra) return "ausente";
  if (compra.estado === "confirmado") return "confirmado";
  if (compra.usados > 20) return "uso_excedido";

  const stripe = adaptadorStripe();
  const sessao = await stripe.lerRecarga(compra.sessao_id);
  const valor = compra.valor_cents;
  if (!(await validarSessao(sessao, org)) || !sessao.payment_intent || valor === null || valor <= 0 || sessao.amount_total !== valor) {
    return "nao_estornavel";
  }
  const reserva = await atualizarEstorno(admin, org, id, "reservar");
  if (reserva.estado !== "reservado" || !reserva.tentativa) return reserva.estado;
  if (reserva.mudou) {
    await audit({
      action: "otis.estorno_solicitado", actorUserId: ator, organizationId: org,
      actingAsPlatformAdmin: true, bypassedRls: true, resourceType: "otis_recarga", resourceId: id,
      metadata: { tentativa: reserva.tentativa, usados: reserva.usados, reservados: reserva.retirados, valor_cents: valor },
    });
  }

  let estorno: EstornoDeRecarga;
  try {
    estorno = await stripe.solicitarEstornoDeRecarga(sessao.payment_intent, valor, reserva.tentativa);
  } catch (erro) {
    if (reserva.mudou && erro instanceof ErroDoProvedor && (erro.status === 401 || erro.status === 403)) {
      await atualizarEstorno(admin, org, id, "cancelar", { tentativa: reserva.tentativa });
      return "nao_estornavel";
    }
    // Uma resposta perdida pode ter confirmado o estorno. A mesma tentativa
    // continua reservada e mantém a chave até o webhook ou nova consulta.
    return "reservado";
  }
  if (estorno.payment_intent !== sessao.payment_intent || estorno.currency !== "brl" || estorno.amount !== valor) {
    throw new Error("estorno_diverge_da_recarga");
  }
  return aplicarDesfecho(admin, org, id, estorno, ator);
}

export async function processarSinalDeEstorno(admin: SupabaseClient, referencia: string): Promise<EstadoDoEstorno> {
  const stripe = adaptadorStripe();
  const estorno = await stripe.lerEstorno(referencia);
  if (estorno.id !== referencia || estorno.currency !== "brl" || !estorno.payment_intent) return "ignorado";
  if (estorno.status !== "succeeded" && !UUID.safeParse(estorno.metadata?.otis_tentativa).success) return "ignorado";
  const sessao = await stripe.procurarRecarga(estorno.payment_intent);
  if (!sessao || sessao.payment_intent !== estorno.payment_intent) return "ignorado";
  const org = UUID.safeParse(sessao.metadata?.organization_id);
  if (!org.success || !(await validarSessao(sessao, org.data))) return "ignorado";
  const { data: empresa, error } = await admin.from("organizations").select("id").eq("id", org.data).maybeSingle();
  if (error) throw new Error(`empresa_ilegivel: ${error.code ?? "sem_codigo"}`);
  if (!empresa) return "ignorado";
  const [compra] = await carregarRecargasParaEstorno(admin, org.data, { coluna: "sessao_id", valor: sessao.id });
  // A Stripe pode entregar o estorno antes do crédito do checkout.
  if (!compra) throw new Error("recarga_aguardando_credito");
  return aplicarDesfecho(admin, org.data, compra.id, estorno, null);
}
