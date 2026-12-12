/**
 * POST /api/v1/otis/recarga/checkout — comprar um pacote de Otis Coins. Só o
 * administrador. O navegador manda o id do pacote; preço e quantidade são do
 * servidor. Nada é creditado aqui: quem credita é o aviso do pagamento
 * (`lib/otis/recarga.handler.ts`).
 *
 * Com a chave Stripe de teste, só o administrador da plataforma compra
 * (`recargaLiberada`).
 *
 * Mesmo molde do Assinar: reserva curta por compare-and-set, e o link ainda
 * aberto do mesmo pacote é devolvido de novo. Não passa pelo gate de coins: é
 * com saldo zero que mais se recarrega. Empresa suspensa não compra (primeiro
 * regulariza o plano); em atraso e ainda liberada, compra.
 */
import { randomUUID } from "node:crypto";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { NextRequest } from "next/server";
import { z } from "zod";

import { chaveDaRequisicao } from "@/lib/api/idempotency";
import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { limiteDoProvedorPorOrg, recusaDoProvedor } from "@/lib/cobranca/falhas";
import { adaptadorStripe, modoDoProvedor } from "@/lib/cobranca/provedores";
import { ErroDoProvedor } from "@/lib/cobranca/provedores/contrato";
import { urlDaRecarga } from "@/lib/cobranca/url";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { moduloLigado } from "@/lib/instalacao/modulos";
import { logger } from "@/lib/logger";
import { IDS_DE_PACOTE, pacoteDeRecarga, recargaLiberada } from "@/lib/otis/pacotes";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const RESERVA_MS = 2 * 60_000;
const VENCIDA = new Date(0).toISOString();
const corpoSchema = z.strictObject({ pacote: z.enum(IDS_DE_PACOTE) });

interface Aberto {
  pacote: string | null;
  url: string | null;
  sessao_id: string | null;
  expira_em: string;
}

export async function POST(req: NextRequest) {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const authz = await requireRole("admin", { requestId, resource: "otis_recarga" });
  if (!authz.ok) return authz.response;
  const admin = createAdminClient();
  if (!(await moduloLigado(admin, "cobranca"))) return fail("not_found", "Not found", 404, { requestId });
  const chave = chaveDaRequisicao(req);
  if (chave !== null && !z.string().uuid().safeParse(chave).success) {
    return fail("validation_error", "Idempotency-Key deve ser UUID", 400, { requestId });
  }
  const corpo = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return fail("validation_failed", "Pedido inválido.", 400, { requestId, details: corpo.error.flatten() });
  const pacote = pacoteDeRecarga(corpo.data.pacote)!;
  const orgId = authz.org.orgId;
  const recusar = (status: number, code: string, message: string) => fail(code, message, status, { requestId });
  const emPreparo = () => recusar(409, "checkout_em_preparo", "Já estamos gerando o seu link de pagamento. Aguarde alguns segundos.");

  const [saldo, assinatura, aberto] = await Promise.all([
    admin.from("otis_saldos").select("organization_id").eq("organization_id", orgId).maybeSingle(),
    admin.from("cobranca_assinaturas").select("provedor, provedor_cliente_id").eq("organization_id", orgId).maybeSingle(),
    admin.from("otis_recarga_checkouts").select("pacote, url, sessao_id, expira_em").eq("organization_id", orgId).maybeSingle(),
  ]);
  if (saldo.error || assinatura.error || aberto.error) return recusar(500, "internal_error", "Não foi possível ler o saldo.");
  if (!saldo.data) return recusar(409, "sem_saldo_de_coins", "Sua empresa não usa Otis Coins: não há o que recarregar.");
  const modo = await modoDoProvedor("stripe");
  if (!modo) return recusar(409, "provedor_nao_conectado", "O administrador do sistema ainda não conectou o pagamento.");
  if (!recargaLiberada(modo, authz.user)) return recusar(403, "recarga_indisponivel", "A recarga ainda não está disponível.");
  if (!(await limiteDoProvedorPorOrg(orgId))) {
    return fail("rate_limited", "Muitas tentativas seguidas. Aguarde um minuto e tente de novo.", 429, {
      requestId,
      headers: { "Retry-After": "60" },
    });
  }

  const stripe = adaptadorStripe();
  const linha = aberto.data as Aberto | null;
  const viva = linha !== null && Date.parse(linha.expira_em) > Date.now();
  if (viva && !linha.url) return emPreparo();

  let reserva: string | null = null;
  try {
    // Só reusa link que a Stripe ainda aceita: pago ou expirado gera outro.
    if (viva && linha.url && linha.sessao_id && linha.pacote === pacote.id) {
      if ((await stripe.lerRecarga(linha.sessao_id)).status === "open") return ok({ url: linha.url }, { requestId });
    }

    reserva = new Date(Date.now() + RESERVA_MS).toISOString();
    const nova = { pacote: null, url: null, sessao_id: null, expira_em: reserva };
    if (linha) {
      const { data, error } = await admin
        .from("otis_recarga_checkouts")
        .update(nova)
        .eq("organization_id", orgId)
        .eq("expira_em", linha.expira_em)
        .select("organization_id")
        .maybeSingle();
      if (error) throw new Error(`otis: reserva falhou (${error.code})`);
      if (!data) return emPreparo();
    } else {
      const { error } = await admin.from("otis_recarga_checkouts").insert({ organization_id: orgId, ...nova });
      if (error?.code === "23505") return emPreparo();
      if (error) throw new Error(`otis: reserva falhou (${error.code})`);
    }

    const a = assinatura.data as { provedor: string | null; provedor_cliente_id: string | null } | null;
    const clienteRef =
      (a?.provedor === "stripe" ? a.provedor_cliente_id : null) ?? (await criarCliente(admin, stripe, orgId, authz.user.email));
    const inicio = await stripe.iniciarRecarga({
      clienteRef,
      orgId,
      pacote,
      urlDeVolta: urlDaRecarga(),
      chaveIdempotencia: chave ?? randomUUID(),
    });
    const { data: gravada, error } = await admin
      .from("otis_recarga_checkouts")
      .update({ pacote: pacote.id, url: inicio.url, sessao_id: inicio.sessaoId, expira_em: inicio.expiraEm.toISOString() })
      .eq("organization_id", orgId)
      .eq("expira_em", reserva)
      .select("organization_id")
      .maybeSingle();
    if (error || !gravada) throw new Error(`otis: link não gravado (${error?.code ?? "reserva_perdida"})`);
    void audit({
      action: "otis.recarga_iniciada",
      actorUserId: authz.user.id,
      organizationId: orgId,
      resourceType: "otis_saldo",
      resourceId: orgId,
      requestId,
      metadata: { pacote: pacote.id, coins: pacote.coins, valor_cents: pacote.precoCents, modo },
    });
    return ok({ url: inicio.url }, { requestId });
  } catch (e) {
    // A reserva que não sai expira sozinha em RESERVA_MS.
    if (reserva) {
      await admin.from("otis_recarga_checkouts").update({ expira_em: VENCIDA }).eq("organization_id", orgId).eq("expira_em", reserva);
    }
    if (e instanceof ErroDoProvedor) {
      const r = recusaDoProvedor(e);
      return recusar(r.status, r.code, r.message);
    }
    logger.error("otis: checkout de recarga falhou", {
      requestId,
      organizationId: orgId,
      erro: e instanceof Error ? e.message : "desconhecido",
    });
    return recusar(500, "internal_error", "Não foi possível gerar o link de pagamento. Tente de novo em instantes.");
  }
}

async function criarCliente(
  admin: SupabaseClient,
  stripe: ReturnType<typeof adaptadorStripe>,
  orgId: string,
  email: string,
): Promise<string> {
  const { data, error } = await admin.from("organizations").select("legal_name, display_name").eq("id", orgId).maybeSingle();
  if (error) throw new Error(`otis: empresa ilegível (${error.code})`);
  const nomes = data as { legal_name: string | null; display_name: string } | null;
  return stripe.garantirCliente({ id: orgId, nome: nomes?.legal_name || nomes?.display_name || orgId, email, documento: null });
}
