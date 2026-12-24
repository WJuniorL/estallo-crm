"use client";

import { Check } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { showApiError } from "@/components/feedback/ApiErrorToast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";
import { diferencaProporcional } from "@/lib/cobranca/diferenca";
import {
  MESES_DO_INTERVALO,
  mensalidadeEquivalente,
  NOME_DO_INTERVALO,
  POR_INTERVALO,
} from "@/lib/cobranca/intervalo";
import { INTERVALOS, type Intervalo } from "@/lib/cobranca/vocabulario";
import { useIdioma } from "@/lib/i18n/IdiomaProvider";
import { APRESENTACAO_DOS_NIVEIS, DESCONTO_DO_INTERVALO } from "@/lib/planos/apresentacao";
import type { PlanoDaVitrine } from "@/lib/planos/catalogo";
import { randomId } from "@/lib/random-id";
import { itensDoPlano } from "@/lib/planos/recursos";
import { cn } from "@/lib/utils";

export interface PropsDaEscolha {
  planos: readonly PlanoDaVitrine[];
  /** O plano da assinatura da empresa; `null` = vitrine ou empresa isenta. */
  atualId: string | null;
  /** A empresa pode trocar de plano agora (teste grátis ou em dia, sem cancelamento marcado). */
  podeEscolher: boolean;
  /** Assinatura viva no provedor: só o mesmo intervalo do plano atual é escolhível. */
  intervaloTravado: boolean;
  /** Plano liberado pela Estallo e pago por fora: reduzir ou mudar o período passa pela Estallo. */
  liberadoPelaEstallo?: boolean;
  /** Assinatura `ativa` (paga): subir cobra a diferença na hora, descer vale na renovação. */
  planoPago?: boolean;
  /** Fim do período pago (ISO): a base da diferença que a tela mostra. */
  proximoVencimento?: string | null;
  /** Voltou do checkout da diferença e o aviso do pagamento ainda não aplicou o plano. */
  trocaEmConfirmacao?: boolean;
  /** A troca já marcada para a renovação, com a data pronta (fuso da empresa). */
  agendado?: { id: string; dia: string } | null;
}

/**
 * A vitrine de planos de Plano e cobrança: mensal, semestral e anual, três
 * níveis. No semestral e no anual o número grande é a MENSALIDADE equivalente
 * (decisão do dono, 12/11/2026); o valor cobrado no período fica pequeno embaixo.
 * Escolher troca o plano da assinatura (POST /plano); quem cobra é o Assinar.
 */
export function EscolhaDePlano({
  planos,
  atualId,
  podeEscolher,
  intervaloTravado,
  liberadoPelaEstallo = false,
  planoPago = false,
  proximoVencimento = null,
  trocaEmConfirmacao = false,
  agendado = null,
}: PropsDaEscolha) {
  const t = useT();
  const idioma = useIdioma();
  const router = useRouter();
  const atual = planos.find((p) => p.id === atualId) ?? null;
  const intervalos = INTERVALOS.filter((i) => planos.some((p) => p.intervalo === i));
  const [intervalo, setIntervalo] = useState<Intervalo>(atual?.intervalo ?? intervalos[0] ?? "mes");
  const [escolhendo, setEscolhendo] = useState<string | null>(null);

  const brl = (cents: number) =>
    new Intl.NumberFormat(idioma, {
      style: "currency",
      currency: "BRL",
      minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    }).format(cents / 100);
  const compacto = new Intl.NumberFormat(idioma, { notation: "compact", maximumFractionDigits: 1 });

  const doIntervalo = useMemo(
    () => planos.filter((p) => p.intervalo === intervalo),
    [planos, intervalo],
  );

  async function escolher(id: string) {
    setEscolhendo(id);
    try {
      const r = await apiClient.post<{ data?: { quando?: string; url?: string } }>(
        "/api/v1/cobranca/assinatura/plano",
        { plano_id: id },
        { idempotencyKey: randomId() },
      );
      // Subir de plano paga a diferença: o plano só muda depois que o pagamento é confirmado.
      if (r.data?.quando === "pagamento" && r.data.url) {
        window.location.assign(r.data.url);
        return;
      }
      router.refresh();
    } catch (err) {
      showApiError(err);
    } finally {
      setEscolhendo(null);
    }
  }

  if (planos.length === 0) return null;

  return (
    <section className="space-y-5" aria-labelledby="escolha-de-plano">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="escolha-de-plano" className="font-display text-xl font-semibold">
            {t("Escolha seu plano")}
          </h2>
          <p className="mt-1 text-sm text-text-muted">
            {t("Uma opção para cada etapa da sua operação.")}
          </p>
        </div>
        {intervalos.length > 1 && (
          <div
            role="radiogroup"
            aria-label={t("Período de cobrança")}
            className="inline-flex rounded-lg border border-border bg-surface p-1"
          >
            {intervalos.map((i) => (
              <button
                key={i}
                type="button"
                role="radio"
                aria-checked={intervalo === i}
                onClick={() => setIntervalo(i)}
                className={cn(
                  "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                  intervalo === i
                    ? "bg-accent text-accent-foreground"
                    : "text-text-muted hover:text-text",
                )}
              >
                {t(NOME_DO_INTERVALO[i])}
                {DESCONTO_DO_INTERVALO[i] > 0 && (
                  <span
                    className={cn(
                      "ml-1.5 text-xs",
                      intervalo === i ? "opacity-90" : "text-success-fg",
                    )}
                  >
                    −{DESCONTO_DO_INTERVALO[i]}%
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
      </div>

      {trocaEmConfirmacao && (
        <p
          role="status"
          className="rounded-lg border border-border bg-accent-soft p-3 text-sm text-text"
        >
          {t(
            "Recebemos o seu pagamento. O plano novo é aplicado em instantes; recarregue a página se ainda não mudou.",
          )}
        </p>
      )}
      {planoPago && (
        <p
          role="note"
          className="rounded-lg border border-border bg-surface p-3 text-sm text-text-muted"
        >
          {t(
            "Ao subir de plano, você paga agora só a diferença proporcional ao que falta do período, e o plano novo vale na hora. Para reduzir o plano, a mudança vale na renovação, sem devolução do período já pago.",
          )}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        {doIntervalo.map((p) => {
          const nivel = Object.values(APRESENTACAO_DOS_NIVEIS).find((n) => n.nome === p.nome);
          const ehAtual = p.id !== null && p.id === atualId;
          const ehAgendado = p.id !== null && p.id === agendado?.id;
          const bloqueadoPeloIntervalo =
            intervaloTravado && atual !== null && p.intervalo !== atual.intervalo;
          const meses = MESES_DO_INTERVALO[p.intervalo];
          const mesmoPeriodo = atual !== null && p.intervalo === atual.intervalo;
          const sobe =
            planoPago &&
            !ehAtual &&
            atual !== null &&
            mesmoPeriodo &&
            mensalidadeEquivalente(p.preco_cents, p.intervalo) >
              mensalidadeEquivalente(atual.preco_cents, atual.intervalo);
          const desce = planoPago && !ehAtual && atual !== null && mesmoPeriodo && !sobe;
          const diferenca = sobe
            ? diferencaProporcional({
                precoAtualCents: atual!.preco_cents,
                precoNovoCents: p.preco_cents,
                intervalo: p.intervalo,
                proximoVencimento: proximoVencimento ? new Date(proximoVencimento) : null,
                agora: new Date(),
              })
            : null;
          const descidaBloqueada = desce && liberadoPelaEstallo;
          return (
            <Card
              key={p.id ?? `${p.nome}-${p.intervalo}`}
              data-plano={p.nome}
              className={cn(
                "flex flex-col gap-5 p-6",
                ehAtual && "border-accent",
                !ehAtual && nivel?.destaque && "border-border-strong shadow-md",
              )}
            >
              <div>
                <div className="flex min-h-6 items-center justify-between gap-2">
                  <h3 className="font-display text-xl font-semibold">{p.nome}</h3>
                  {ehAtual ? (
                    <Badge variant="success">{t("Seu plano")}</Badge>
                  ) : nivel?.destaque ? (
                    <Badge>{t("Mais escolhido")}</Badge>
                  ) : null}
                </div>
                {nivel && (
                  <p className="mt-2 min-h-10 text-sm text-text-muted">{t(nivel.descricao)}</p>
                )}
              </div>
              <div>
                <p>
                  <span className="font-display text-4xl font-semibold tracking-tight tabular-nums" data-mensalidade>
                    {brl(mensalidadeEquivalente(p.preco_cents, p.intervalo))}
                  </span>
                  <span className="ml-1 text-sm text-text-muted">{t("/mês")}</span>
                </p>
                <p className="mt-1 text-xs text-text-muted" data-periodo>
                  {meses === 1
                    ? t("Cobrança mensal recorrente")
                    : `${brl(p.preco_cents)} ${t(POR_INTERVALO[p.intervalo])} · ${t("cobrado de uma vez")}`}
                </p>
              </div>
              <div className="space-y-2">
                {p.id === null ? (
                  <Button
                    disabled
                    className="w-full"
                    variant="secondary"
                    title={t("A contratação abre quando a cobrança estiver ligada.")}
                  >
                    {t("Contratação em breve")}
                  </Button>
                ) : ehAgendado ? (
                  <Button
                    disabled
                    className="w-full"
                    variant="secondary"
                    title={t("Vale a partir da renovação, sem devolução do período pago.")}
                  >
                    {`${t("Agendado para")} ${agendado!.dia}`}
                  </Button>
                ) : ehAtual && agendado ? (
                  // Escolher o plano atual desfaz a troca agendada (`trocarPlanoDaOrg`).
                  <Button
                    className="w-full"
                    variant="secondary"
                    disabled={!podeEscolher || escolhendo !== null}
                    carregando={escolhendo === p.id}
                    onClick={() => void escolher(p.id!)}
                  >
                    {t("Manter este plano")}
                  </Button>
                ) : ehAtual ? (
                  <Button
                    disabled
                    className="w-full"
                    variant="secondary"
                    title={t("Este é o plano da sua assinatura.")}
                  >
                    {t("Plano atual")}
                  </Button>
                ) : (
                  <Button
                    className="w-full"
                    variant={nivel?.destaque ? "primary" : "secondary"}
                    disabled={
                      !podeEscolher ||
                      bloqueadoPeloIntervalo ||
                      descidaBloqueada ||
                      (diferenca !== null && !diferenca.ok) ||
                      escolhendo !== null
                    }
                    carregando={escolhendo !== null}
                    onClick={() => void escolher(p.id!)}
                  >
                    {escolhendo === p.id
                      ? t("Trocando…")
                      : sobe
                        ? t("Subir para este plano")
                        : desce && !liberadoPelaEstallo
                          ? t("Mudar na renovação")
                          : t("Escolher este plano")}
                  </Button>
                )}
                {ehAtual && agendado && (
                  <p className="text-xs text-text-muted">
                    {t("Cancela a mudança agendada. Nada é cobrado agora.")}
                  </p>
                )}
                {diferenca?.ok && (
                  <p className="text-xs text-text-muted" data-diferenca>
                    {t("Você paga agora")} {brl(diferenca.cents)}{" "}
                    {t("pela diferença até a renovação.")}
                  </p>
                )}
                {diferenca !== null && !diferenca.ok && (
                  <p className="text-xs text-text-muted">
                    {t(
                      "Não dá para subir agora: falta menos de um dia para a renovação, ou o vencimento não está registrado. Fale com a Estallo.",
                    )}
                  </p>
                )}
                {desce && !liberadoPelaEstallo && (
                  <p className="text-xs text-text-muted">
                    {t("Vale a partir da renovação, sem devolução do período pago.")}
                  </p>
                )}
                {descidaBloqueada && (
                  <p className="text-xs text-text-muted">
                    {t("Para reduzir o plano, fale com a Estallo.")}
                  </p>
                )}
                {bloqueadoPeloIntervalo && (
                  <p className="text-xs text-text-muted">
                    {liberadoPelaEstallo
                      ? t("Para mudar o período da assinatura, fale com a Estallo.")
                      : t(
                          "Para mudar o período da assinatura, cancele e assine de novo no período desejado.",
                        )}
                  </p>
                )}
              </div>
              <ul className="space-y-3 border-t border-border pt-5 text-sm text-text">
                {itensDoPlano(p).map((item) => {
                  const n = item.n === undefined ? "" : compacto.format(item.n);
                  return (
                    <li key={item.frase} className="flex gap-2">
                      <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-success-fg" />
                      <span>
                        {t(item.frase)
                          .replace("{n}", n)
                          .replace("{e}", String(item.e ?? ""))}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </Card>
          );
        })}
      </div>
    </section>
  );
}
