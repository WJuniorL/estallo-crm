import Link from "next/link";
import type { ReactNode } from "react";

import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import type { DadosDoPainel } from "@/lib/cobranca/painel";
import { formatadorDeData } from "@/lib/cobranca/fuso";
import { ehIntervalo, POR_INTERVALO } from "@/lib/cobranca/intervalo";
import { ROTULO_DO_ESTADO } from "@/lib/cobranca/rotulos";
import type { EstadoDaAssinatura } from "@/lib/cobranca/vocabulario";
import { traduzir } from "@/lib/i18n/dicionario";
import type { Idioma } from "@/lib/i18n/idiomas";
import { TRIAL_DIAS } from "@/lib/planos/catalogo";
import { cn } from "@/lib/utils";

const COR_DO_ESTADO: Record<EstadoDaAssinatura, BadgeProps["variant"]> = {
  trial: "info",
  ativa: "success",
  em_atraso: "error",
  cancelada: "neutral",
};

/**
 * O painel da assinatura da empresa (spec da cobrança §9): o plano e a situação em
 * cima, com as ações; embaixo, o uso contra os limites. Sem hooks: é desenhado pelo
 * servidor, no idioma de quem abriu.
 */
export function PainelDaAssinatura({
  dados,
  idioma,
  acoes = null,
}: {
  dados: DadosDoPainel;
  idioma: Idioma;
  /** Pagar, gerenciar, cancelar (`AcoesDaAssinatura`): moram no cartão do plano. */
  acoes?: ReactNode;
}) {
  const t = (texto: string) => traduzir(texto, idioma);
  const data = formatadorDeData(idioma, dados.fuso, { dateStyle: "short" });
  const brl = new Intl.NumberFormat(idioma, { style: "currency", currency: "BRL" });

  if (!dados.assinatura || !dados.plano) {
    return (
      <Card className="p-6">
        <h2 className="font-display text-lg font-semibold">{t("Seu plano")}</h2>
        <p className="mt-2 text-sm text-text-muted">
          {t("Sua empresa não tem plano de cobrança: não paga e não tem limites.")}
        </p>
      </Card>
    );
  }

  const { assinatura: a, plano: p, uso } = dados;
  const dia = (v: string | null) => (v ? data.format(new Date(v)) : "");
  const situacao = situacaoDaAssinatura(a, t, dia);
  const rotulo = t(ROTULO_DO_ESTADO[a.estado]);
  const diasDeTeste = a.estado === "trial" ? diasAte(a.trial_ate) : null;
  const medidores: { chave: string; nome: string; usados: number; limite: number | null }[] = [
    { chave: "assentos", nome: "Pessoas", usados: uso.assentos, limite: p.max_assentos },
    { chave: "canais", nome: "Números conectados", usados: uso.canais, limite: p.max_canais },
    { chave: "leads", nome: "Leads", usados: uso.leads, limite: p.max_leads },
    { chave: "automacoes", nome: "Automações", usados: uso.automacoes, limite: p.max_automacoes },
    { chave: "pipelines", nome: "Pipelines", usados: uso.pipelines, limite: p.max_pipelines },
    { chave: "etapas", nome: "Etapas no maior pipeline", usados: uso.etapas, limite: p.max_etapas_por_pipeline },
    { chave: "webhooks", nome: "Webhooks", usados: uso.webhooks, limite: p.max_webhooks },
  ];

  return (
    <div className="space-y-6">
      <Card className="overflow-hidden">
        <div className="flex flex-col gap-6 p-6 md:flex-row md:items-start md:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-medium text-text-muted">{t("Seu plano")}</p>
              <Badge variant={COR_DO_ESTADO[a.estado]}>{rotulo}</Badge>
            </div>
            <h2 className="font-display text-3xl leading-tight font-semibold tracking-tight">{p.nome}</h2>
            {situacao !== rotulo && <p className="text-sm">{situacao}</p>}
            {a.plano_agendado && (
              <p className="text-sm">
                {t("Novo plano a partir de")} {dia(a.proximo_vencimento)}: {a.plano_agendado.nome}
              </p>
            )}
            {a.modo === "teste" && (
              <p className="text-xs text-warning-fg">{t("Modo de teste: nenhum pagamento aqui é real.")}</p>
            )}
          </div>
          <div className="shrink-0 md:text-right">
            <p className="font-display text-2xl font-semibold tabular-nums">{brl.format(p.preco_cents / 100)}</p>
            <p className="text-sm text-text-muted">
              {t(POR_INTERVALO[ehIntervalo(p.intervalo) ? p.intervalo : "mes"])}
            </p>
          </div>
        </div>
        {diasDeTeste !== null && (
          <div className="space-y-2 px-6 pb-6">
            <Barra parte={diasDeTeste / TRIAL_DIAS} />
            <p className="text-xs text-text-muted">
              {diasDeTeste === 1
                ? t("Falta 1 dia de teste. Assine para não interromper o atendimento.")
                : t("Faltam {n} dias de teste. Assine quando quiser: a cobrança só começa no fim do teste.").replace(
                    "{n}",
                    String(diasDeTeste),
                  )}
            </p>
          </div>
        )}
        {/* `empty:hidden`: sem ação possível (plano liberado pela Estallo), o rodapé some inteiro. */}
        <div className="border-t border-border bg-bg px-6 py-4 empty:hidden">{acoes}</div>
      </Card>

      <Card className="@container p-6">
        <h2 className="font-display text-lg font-semibold">{t("Uso do plano")}</h2>
        <dl className="mt-5 grid gap-x-8 gap-y-6 @md:grid-cols-2 @3xl:grid-cols-3">
          {medidores.map((m) => (
            <Medidor
              key={m.chave}
              chave={m.chave}
              nome={t(m.nome)}
              parte={m.limite === null ? null : m.limite === 0 ? 1 : m.usados / m.limite}
              // "2 de 3"; sem teto, "2 · sem limite" (e não "2 de sem limite").
              valor={
                m.limite === null
                  ? `${m.usados.toLocaleString(idioma)} · ${t("sem limite")}`
                  : t("{usados} de {limite}")
                      .replace("{usados}", m.usados.toLocaleString(idioma))
                      .replace("{limite}", m.limite.toLocaleString(idioma))
              }
            />
          ))}
          <Medidor chave="api" nome={t("API REST")} valor={p.libera_api ? t("Incluída") : t("Não incluída")} />
          {p.franquia_coins !== null && (
            <Medidor chave="ia" nome={t("Otis Coins por mês")} valor={p.franquia_coins.toLocaleString(idioma)}>
              <Link href="/app/ai/usage" className="text-xs font-medium underline underline-offset-4">
                {t("Ver saldo e consumo")}
              </Link>
            </Medidor>
          )}
        </dl>
      </Card>
    </div>
  );
}

/** Uma linha do uso. A barra só existe quando há teto: sem teto não há o que encher. */
function Medidor({
  chave,
  nome,
  valor,
  parte = null,
  children,
}: {
  chave: string;
  nome: string;
  valor: string;
  parte?: number | null;
  children?: ReactNode;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <dt className="text-text-muted">{nome}</dt>
        <dd data-uso={chave} className="font-semibold tabular-nums">
          {valor}
        </dd>
      </div>
      {parte !== null && <Barra parte={parte} alerta />}
      {children}
    </div>
  );
}

/** Decorativa: o número ao lado já diz tudo a quem usa leitor de tela. */
function Barra({ parte, alerta = false }: { parte: number; alerta?: boolean }) {
  const pct = Math.min(100, Math.max(0, parte * 100));
  const cor = alerta && pct >= 100 ? "bg-error" : alerta && pct >= 80 ? "bg-warning" : "bg-accent";
  return (
    <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-surface-elevated">
      <div className={cn("h-full rounded-full", cor)} style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Dias que faltam para `v`, arredondados para cima; `null` sem data ou já passada. */
function diasAte(v: string | null): number | null {
  const falta = v ? Date.parse(v) - Date.now() : 0;
  return falta > 0 ? Math.ceil(falta / 86_400_000) : null;
}

/** A situação em linguagem simples (spec §9). Uma função, para a tela e o hub dizerem a mesma coisa. */
function situacaoDaAssinatura(
  a: NonNullable<DadosDoPainel["assinatura"]>,
  t: (texto: string) => string,
  dia: (v: string | null) => string,
): string {
  switch (a.estado) {
    case "trial":
      if (!a.trial_ate) return t(ROTULO_DO_ESTADO.trial);
      return `${t("Teste grátis até")} ${dia(a.trial_ate)}${a.assinaturas_vivas > 0 ? ` · ${t("1ª cobrança agendada")}` : ""}`;
    case "ativa":
      return a.cancela_no_fim && a.proximo_vencimento ? `${t("Cancelada, acesso até")} ${dia(a.proximo_vencimento)}` : t(ROTULO_DO_ESTADO.ativa);
    case "em_atraso":
      return a.vencida_desde ? `${t("Em atraso desde")} ${dia(a.vencida_desde)}` : t(ROTULO_DO_ESTADO.em_atraso);
    case "cancelada":
      return a.proximo_vencimento && Date.parse(a.proximo_vencimento) > Date.now()
        ? `${t("Cancelada, acesso até")} ${dia(a.proximo_vencimento)}`
        : t(ROTULO_DO_ESTADO.cancelada);
  }
}
