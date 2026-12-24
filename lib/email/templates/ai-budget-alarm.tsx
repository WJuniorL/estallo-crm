/**
 * AI budget alarm email (PT-BR). Plain HTML — no React Email runtime.
 *
 * SEM CHAMADOR HOJE. O único era `workers/ai-budget-checker.cron.ts`, apagado na
 * limpeza do teto de orçamento (0159) por nunca ter tido agendador. Quem avisa o
 * cliente que o gasto passou do ponto escolhido é o item `budget_warning` na
 * Central (`agent_inbox_items`), aberto pelo próprio gate. Este arquivo fica de
 * pé porque o alarme POR E-MAIL continua sendo uma peça desejada. O assunto é
 * neutro, para não impor a marca do produto a uma organização com marca própria;
 * por isso a folha também sai sem cabeçalho. O visual vem de `./base.ts`.
 */
import { ACCENT_DO_PRODUTO, barra, botao, escapar, forte, montarFolha, painel, paragrafo, titulo } from "./base";

export interface BudgetAlarmEmailOptions {
  pct: number;
  consumedCents: number;
  limitCents: number;
  orgName?: string | null;
  dashboardUrl: string;
}

const brl = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "USD",
});

function fmt(cents: number): string {
  return brl.format(cents / 100);
}

export function buildBudgetAlarmEmail(opts: BudgetAlarmEmailOptions): {
  subject: string;
  html: string;
  text: string;
} {
  const pctStr = `${opts.pct.toFixed(2)}%`;
  const subject = `Alerta IA: orçamento atingiu ${pctStr}`;
  const chamada = `Orçamento mensal de IA atingiu ${pctStr}`;
  const consumo = `Consumo no mês: ${forte(escapar(fmt(opts.consumedCents)))} de ${forte(escapar(fmt(opts.limitCents)))}.`;

  const html = montarFolha({
    idioma: "pt-BR",
    titulo: chamada,
    previa: `Consumo no mês: ${fmt(opts.consumedCents)} de ${fmt(opts.limitCents)}.`,
    marca: null,
    corpo: [
      titulo(chamada),
      opts.orgName ? paragrafo(`Organização: ${forte(escapar(opts.orgName))}`, 24) : "",
      painel(`${consumo}${barra(opts.pct, ACCENT_DO_PRODUTO)}`),
      paragrafo(
        "Ao atingir 100%, o bot de IA será automaticamente pausado ou desabilitado conforme a política configurada. Atendimento humano segue normalmente.",
        28,
      ),
      botao({ rotulo: "Ver dashboard de uso", href: escapar(opts.dashboardUrl), marca: { accent: ACCENT_DO_PRODUTO, accentFg: "#ffffff" } }),
    ],
    rodape: [
      "Este alerta é enviado automaticamente uma vez a cada 24h enquanto o consumo permanecer acima do limite configurado.",
    ],
  });

  const text = [
    `Orçamento mensal de IA atingiu ${pctStr}.`,
    opts.orgName ? `Organização: ${opts.orgName}` : "",
    `Consumo: ${fmt(opts.consumedCents)} de ${fmt(opts.limitCents)}.`,
    "",
    `Dashboard: ${opts.dashboardUrl}`,
  ]
    .filter(Boolean)
    .join("\n");

  return { subject, html, text };
}
