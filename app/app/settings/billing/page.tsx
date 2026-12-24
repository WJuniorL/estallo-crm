import { redirect } from "next/navigation";

import { requireAuth, resolveActiveOrg } from "@/lib/auth/server";
import { ROLE_RANK } from "@/lib/auth/types";
import { AcoesDaAssinatura } from "@/components/cobranca/AcoesDaAssinatura";
import { EscolhaDePlano } from "@/components/cobranca/EscolhaDePlano";
import { ModalPlanoExpirado } from "@/components/cobranca/ModalPlanoExpirado";
import { PainelDaAssinatura } from "@/components/cobranca/PainelDaAssinatura";
import { formatadorDeData } from "@/lib/cobranca/fuso";
import { ehIntervalo } from "@/lib/cobranca/intervalo";
import { lerPainelDaAssinatura } from "@/lib/cobranca/painel";
import { lerAcessoDaAssinatura } from "@/lib/cobranca/acesso-da-assinatura-servidor";
import { TITULO_PLANO_EXPIRADO } from "@/lib/cobranca/plano-expirado";
import { traduzir } from "@/lib/i18n/dicionario";
import { moduloLigado } from "@/lib/instalacao/modulos";
import { vitrineDoCatalogo, type PlanoDaVitrine } from "@/lib/planos/catalogo";
import { tipoDaSuspensao } from "@/lib/organizacao/operante";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata = { title: "Plano e cobrança" };
export const dynamic = "force-dynamic";

/**
 * Plano e cobrança (spec da cobrança §9). Com a cobrança ligada: o painel da
 * assinatura, as ações (Assinar, Gerenciar pagamento, Cancelar) e a vitrine de
 * planos, onde a empresa escolhe nível e período. Desligada: a mesma vitrine,
 * com o catálogo da Estallo e sem contratação.
 *
 * A troca de plano mora na vitrine; por isso as ações recebem `planosParaTroca`
 * vazio — duas portas para a mesma troca confundem.
 */
export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ voltou?: string; plano_expirado?: string }>;
}) {
  const user = await requireAuth();
  const activeOrg = await resolveActiveOrg(user);
  if (!activeOrg) redirect("/403");
  const idioma = user.idioma;
  const t = (texto: string) => traduzir(texto, idioma);
  const params = await searchParams;
  const planoExpirado = async () =>
    tipoDaSuspensao(activeOrg.org_status, activeOrg.suspended_kind) === "cobranca" ||
    (await lerAcessoDaAssinatura(activeOrg.orgId)).tipo === "somente_leitura";
  const modalDaRecusa =
    params.plano_expirado === "1" && (await planoExpirado()) ? (
      <ModalPlanoExpirado somenteLeitura={false} abrirAoEntrar />
    ) : null;
  if (ROLE_RANK[activeOrg.role] < ROLE_RANK.admin) {
    if (!(await planoExpirado())) redirect("/403");
    return (
      <section className="mx-auto max-w-2xl space-y-3 p-6">
        {modalDaRecusa}
        <h1 className="es-page-title">{t(TITULO_PLANO_EXPIRADO)}</h1>
        <p>{t("Peça à pessoa que administra a empresa para renovar ou contratar um plano.")}</p>
      </section>
    );
  }
  const admin = createAdminClient();
  const painel = (await moduloLigado(admin, "cobranca"))
    ? await lerPainelDaAssinatura(admin, activeOrg.orgId)
    : null;

  const a = painel?.assinatura ?? null;
  // `ativa` sem provedor = plano liberado pela Estallo e pago por fora.
  const liberadoPelaEstallo = a?.estado === "ativa" && a.provedor === null;
  // Voltou do checkout da diferença e a troca ainda não foi aplicada pelo aviso do pagamento.
  const { data: trocaAberta } =
    params.voltou === "1" && a
      ? await admin
          .from("cobranca_trocas_de_plano")
          .select("id")
          .eq("organization_id", activeOrg.orgId)
          .eq("estado", "aberta")
          .not("sessao_id", "is", null)
          .maybeSingle()
      : { data: null };
  const trocaEmConfirmacao = trocaAberta !== null;
  const vitrine: PlanoDaVitrine[] = painel
    ? painel.catalogo.flatMap((p) =>
        ehIntervalo(p.intervalo) ? [{ ...p, intervalo: p.intervalo }] : [],
      )
    : vitrineDoCatalogo();

  return (
    <div className="mx-auto w-full max-w-6xl space-y-8">
      {modalDaRecusa}
      <header>
        {/* Mesmo nome do item de menu (catalogo.ts), ligada ou não. */}
        <h1 className="es-page-title">{t("Plano e cobrança")}</h1>
        <p className="mt-2 text-sm text-text-muted">
          {t("Acompanhe sua assinatura, o uso da empresa e troque de plano quando precisar.")}
        </p>
      </header>
      {painel ? (
        <>
          <PainelDaAssinatura
            dados={painel}
            idioma={idioma}
            acoes={
              a && (
                <AcoesDaAssinatura
                  estado={a.estado}
                  temProvedor={a.provedor !== null}
                  assinaturasVivas={a.assinaturas_vivas}
                  linkDePagamento={a.link_de_pagamento}
                  cancelaNoFim={a.cancela_no_fim}
                  planosParaTroca={[]}
                  voltouDoCheckout={params.voltou === "1"}
                  noHub={false}
                  fuso={painel.fuso}
                />
              )
            }
          />
          {a && (
            <EscolhaDePlano
              liberadoPelaEstallo={liberadoPelaEstallo}
              planoPago={a.estado === "ativa"}
              proximoVencimento={a.proximo_vencimento}
              trocaEmConfirmacao={trocaEmConfirmacao}
              agendado={
                a.plano_agendado && a.proximo_vencimento
                  ? {
                      id: a.plano_agendado.id,
                      dia: formatadorDeData(idioma, painel.fuso, { dateStyle: "short" }).format(
                        new Date(a.proximo_vencimento),
                      ),
                    }
                  : null
              }
              planos={vitrine}
              atualId={painel.plano?.id ?? null}
              podeEscolher={
                a.estado === "cancelada"
                  ? a.assinaturas_vivas === 0
                  : (a.estado === "trial" ||
                      a.estado === "ativa" ||
                      (a.estado === "em_atraso" && !painel.intervaloTravado)) &&
                    !a.cancela_no_fim
              }
              intervaloTravado={painel.intervaloTravado || liberadoPelaEstallo}
            />
          )}
        </>
      ) : (
        <>
          <div
            role="note"
            className="rounded-lg border border-border bg-accent-soft p-4 text-sm text-text"
          >
            <p className="font-semibold">{t("Contratação em breve")}</p>
            <p className="mt-1">
              {t(
                "Estes são os planos da Estallo. A contratação pelo sistema abre em breve; até lá, nenhuma cobrança é feita.",
              )}
            </p>
          </div>
          <EscolhaDePlano
            planos={vitrine}
            atualId={null}
            podeEscolher={false}
            intervaloTravado={false}
          />
        </>
      )}
    </div>
  );
}
