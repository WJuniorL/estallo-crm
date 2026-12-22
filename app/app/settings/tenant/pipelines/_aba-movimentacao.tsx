"use client";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useT } from "@/hooks/i18n/useT";
import { LEAD_STAGES, type LeadStage } from "@/lib/agent-engine/agent/lead-state";
import { ROTULO_DO_PASSO } from "@/lib/leads/agent-mapping";
import type { AcaoDaRegra } from "@/lib/pipelines/config-do-funil";
import { Kanban } from "@/lib/ui/icons";

import { SeletorDeDestino } from "./_destinos";
import { idDoCampoDaRegra, type Contexto, type RegraRascunho } from "./_estado";

/**
 * Movimentação do agente: uma regra por MOMENTO do atendimento, com ação, funil e etapa de destino.
 *
 * Mover dentro do mesmo funil continua gravado como `agent_stage_hint` (0084) — todo leitor antigo
 * segue valendo; mover para OUTRO funil e copiar moram em `crm_agent_stage_rules` (0761). A tela
 * não sabe a diferença: é o servidor que decide onde cada regra é gravada.
 */
/** Um `t("…")` literal por caso — o guarda de i18n lê o texto, não uma tabela. */
function quando(t: (s: string) => string, momento: LeadStage): string {
  switch (momento) {
    case "new": return t("O contato chamou e ainda não recebeu resposta.");
    case "contacted": return t("O agente respondeu pela primeira vez.");
    case "qualifying": return t("O agente está identificando a necessidade.");
    case "qualified": return t("O agente entendeu o que o cliente precisa.");
    case "negotiating": return t("Preço, proposta ou agendamento em discussão.");
    case "won": return t("O cliente fechou a compra.");
    case "lost": return t("O cliente desistiu ou parou de responder.");
  }
}

const ACOES: Array<{ valor: AcaoDaRegra; rotulo: string }> = [
  { valor: "none", rotulo: "Não mover o card" },
  { valor: "move", rotulo: "Mover lead" },
  { valor: "copy", rotulo: "Copiar lead" },
];

export function AbaMovimentacao({ ctx, erro }: { ctx: Contexto; erro: { campo: string } | null }) {
  const t = useT();
  const { r, setR, funilId } = ctx;
  const configuradas = r.regras.filter((g) => g.acao !== "none").length;

  const edita = (momento: LeadStage, f: (g: RegraRascunho) => RegraRascunho) =>
    setR((x) => ({ ...x, regras: x.regras.map((g) => (g.momento === momento ? f(g) : g)) }));

  function mudarAcao(g: RegraRascunho, acao: AcaoDaRegra) {
    edita(g.momento, (atual) =>
      acao === "none"
        ? { ...atual, acao, destPipelineId: "", destStageKey: "" }
        : // Alternar entre mover e copiar preserva o destino que continua válido; a primeira escolha parte do funil atual.
          { ...atual, acao, destPipelineId: atual.destPipelineId || funilId },
    );
  }

  return (
    <div className="rounded-[14px] border border-border bg-surface" data-testid="aba-movimentacao">
      <div className="border-b border-border p-5 sm:px-6">
        <div className="flex items-center gap-2">
          <h3 className="font-[family-name:var(--font-sora)] text-[17px] font-semibold">{t("Movimentação do agente")}</h3>
          <span className="flex-1" />
          <span className="rounded-md bg-surface-elevated px-1.5 py-0.5 text-xs font-bold text-text-muted" id="regras-contador" data-testid="regras-contador">
            {configuradas} {t("de")} {LEAD_STAGES.length} {t("configuradas")}
          </span>
        </div>
        <p className="mt-1.5 text-[13px] leading-relaxed text-text-muted">
          {t("Ao mover, o mesmo card muda de lugar. Ao copiar, o original fica na origem e um novo card usa o mesmo contato.")}
        </p>
      </div>
      <div className="hidden grid-cols-[minmax(0,1.1fr)_minmax(0,0.8fr)_minmax(0,1fr)_minmax(0,1fr)] gap-4 border-b border-border px-6 py-2.5 text-xs font-semibold text-text-muted lg:grid" aria-hidden>
        <span>{t("Momento do atendimento")}</span>
        <span>{t("Ação")}</span>
        <span>{t("Funil de destino")}</span>
        <span>{t("Etapa de destino")}</span>
      </div>
      <ul>
        {r.regras.map((g) => {
          const invalido = erro?.campo === idDoCampoDaRegra(g.momento, "funil") || erro?.campo === idDoCampoDaRegra(g.momento, "etapa");
          return (
            <li
              key={g.momento}
              id={`regra-${g.momento}`}
              data-testid={`passo-${g.momento}`}
              className="grid gap-3 border-b border-border p-4 last:border-0 sm:px-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.8fr)_minmax(0,1fr)_minmax(0,1fr)] lg:items-center lg:gap-4"
            >
              <div className="min-w-0">
                <strong className="block text-sm">{t(ROTULO_DO_PASSO[g.momento])}</strong>
                <small className="mt-0.5 block text-[13px] text-text-muted">{quando(t, g.momento)}</small>
              </div>
              <div className="flex min-w-0 flex-col gap-1.5">
                <label className="text-xs font-medium text-text-muted lg:sr-only" htmlFor={idDoCampoDaRegra(g.momento, "acao")}>{t("Ação")}</label>
                <Select value={g.acao} onValueChange={(v) => mudarAcao(g, v as AcaoDaRegra)}>
                  <SelectTrigger id={idDoCampoDaRegra(g.momento, "acao")} data-testid={`acao-${g.momento}`} aria-label={`${t("Ação")} · ${t(ROTULO_DO_PASSO[g.momento])}`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ACOES.map((a) => (
                      <SelectItem key={a.valor} value={a.valor}>{t(a.rotulo)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {g.acao === "none" ? (
                <div className="flex items-center gap-2 text-[13px] text-text-muted lg:col-span-2" data-testid={`parado-${g.momento}`}>
                  <Kanban size={18} aria-hidden />
                  {t("O card permanece na etapa atual.")}
                </div>
              ) : (
                <SeletorDeDestino
                  ctx={ctx}
                  funilId={g.destPipelineId}
                  etapaKey={g.destStageKey}
                  aoMudarFunil={(id) => edita(g.momento, (a) => ({ ...a, destPipelineId: id, destStageKey: "" }))}
                  aoMudarEtapa={(k) => edita(g.momento, (a) => ({ ...a, destStageKey: k }))}
                  idFunil={idDoCampoDaRegra(g.momento, "funil")}
                  idEtapa={idDoCampoDaRegra(g.momento, "etapa")}
                  rotuloFunil={`${t("Funil de destino")} · ${t(ROTULO_DO_PASSO[g.momento])}`}
                  rotuloEtapa={`${t("Etapa de destino")} · ${t(ROTULO_DO_PASSO[g.momento])}`}
                  invalido={invalido}
                  estiloDeLinha
                />
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
