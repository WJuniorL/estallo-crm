"use client";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { SeloDeAutoria } from "@/components/operacao/SeloDeAutoria";
import { useT } from "@/hooks/i18n/useT";
import { mudadoPorAgente } from "@/lib/operacao/autoria";
import { useTaxasDasEtapas } from "@/hooks/pipelines/useWinRates";
import { PALETA_DE_ETAPAS } from "@/lib/kanban/cor-da-etapa";
import { ROTULO_DO_PASSO } from "@/lib/leads/agent-mapping";
import { contagemDeNegocios, fraseDaTaxa, fraseDeTempoNaEtapa, periodoDaTaxa } from "@/lib/pipelines/frases-da-etapa";
import {
  Archive,
  CaretDown,
  CaretRight,
  CaretUp,
  DotsSixVertical,
  Flag,
  List,
  Robot,
  Plus,
} from "@/lib/ui/icons";
import { cn } from "@/lib/utils";

import { SeletorDeDestino, useEtapasDoDestino } from "./_destinos";
import {
  ativas,
  arquivadas,
  idDoCampoDaEtapa,
  moverEtapa,
  regrasQueApontamPara,
  reposicionar,
  semRegrasPara,
  COR_PADRAO,
  type Contexto,
  type EtapaRascunho,
} from "./_estado";

type Papel = "nenhum" | "won" | "lost";
const ROTULO_DO_PAPEL: Record<Papel, string> = {
  nenhum: "Nada especial",
  won: "Aqui o cliente fecha",
  lost: "Aqui o cliente desiste",
};
const papelDe = (e: EtapaRascunho): Papel => (e.is_won ? "won" : e.is_lost ? "lost" : "nenhum");

let contadorDeNovas = 0;

export function AbaEtapas({
  ctx,
  ativaKey,
  setAtivaKey,
  detalhe,
  setDetalhe,
}: {
  ctx: Contexto;
  ativaKey: string;
  setAtivaKey: (k: string) => void;
  detalhe: boolean;
  setDetalhe: (v: boolean) => void;
}) {
  const t = useT();
  const { r, setR } = ctx;
  const lista = ativas(r);
  const ativa = lista.find((e) => e.key === ativaKey) ?? lista[0];
  const [nova, setNova] = useState(false);
  const [nomeNova, setNomeNova] = useState("");
  const [arquivadasAbertas, setArquivadasAbertas] = useState(false);
  const [saida, setSaida] = useState<EtapaRascunho | null>(null);
  const [transferir, setTransferir] = useState<{ etapa: EtapaRascunho; papel: Papel } | null>(null);
  const arrastando = useRef<string | null>(null);
  const [sobre, setSobre] = useState<string | null>(null);
  const rolagem = useRef<HTMLDivElement>(null);

  // Mantém a etapa selecionada visível sem pular a rolagem da lista.
  useEffect(() => {
    rolagem.current?.querySelector<HTMLElement>("[data-ativa='true']")?.scrollIntoView({ block: "nearest" });
  }, [ativa?.key, lista.length]);

  function adicionar() {
    const nome = nomeNova.trim();
    if (!nome) return;
    if (r.etapas.some((e) => !e.archived && e.name.trim().toLowerCase() === nome.toLowerCase())) {
      toast.error(t("Já existe uma etapa com esse nome."));
      return;
    }
    contadorDeNovas += 1;
    const key = `novo-${Date.now().toString(36)}-${contadorDeNovas}`;
    // A nova entra ao FIM das ativas e antes das etapas de ganho/perda? — não: ao fim, como em `criarEtapa`.
    setR((x) => ({
      ...x,
      etapas: [
        ...x.etapas,
        { key, id: null, name: nome, color: COR_PADRAO, chance: "", dias: "", horas: "", avisar: false, is_won: false, is_lost: false, archived: false, leads: 0, autoria: null, autoriaEm: null },
      ],
    }));
    setAtivaKey(key);
    setDetalhe(true);
    setNova(false);
    setNomeNova("");
  }

  function pedirPapel(e: EtapaRascunho, papel: Papel) {
    if (papelDe(e) === papel) return;
    if (papel === "nenhum") return; // a função some quando OUTRA etapa a assume
    setTransferir({ etapa: e, papel });
  }

  function confirmarPapel() {
    if (!transferir) return;
    const { etapa, papel } = transferir;
    setR((x) => {
      const anterior = x.etapas.find((e) => e.key !== etapa.key && !e.archived && (papel === "won" ? e.is_won : e.is_lost));
      // A etapa que perde a função assume a que a nova tinha (troca), ou vira comum.
      return {
        ...x,
        etapas: x.etapas.map((e) => {
          if (e.key === etapa.key) return { ...e, is_won: papel === "won", is_lost: papel === "lost", chance: "" };
          if (anterior && e.key === anterior.key) return { ...e, is_won: etapa.is_won, is_lost: etapa.is_lost };
          return e;
        }),
        // O vínculo do agente à etapa de ganho/perda segue a função: regras de mesmo funil para a antiga viram «Não mover».
        regras: x.regras.map((g) =>
          g.acao !== "none" && g.destStageKey === anterior?.key && (g.destPipelineId || ctx.funilId) === ctx.funilId && (g.momento === "won" || g.momento === "lost")
            ? { ...g, acao: "none", destPipelineId: "", destStageKey: "" }
            : g,
        ),
      };
    });
    setTransferir(null);
  }

  const posicao = ativa ? lista.findIndex((e) => e.key === ativa.key) : -1;
  const externasDaAtiva = ativa?.id ? ctx.config.externas.filter((x) => x.stage_id === ativa.id) : [];

  return (
    <div className={cn("grid min-h-0 flex-1 gap-5 lg:grid-cols-[minmax(312px,31%)_minmax(0,1fr)]", detalhe && "[&>#etapas-lista-painel]:max-lg:hidden", !detalhe && "[&>#etapa-editor]:max-lg:hidden")}>
      <section id="etapas-lista-painel" className="es-card flex min-h-0 flex-col overflow-hidden rounded-[14px] border border-border bg-surface p-2.5 pt-4" aria-labelledby="etapas-titulo">
        <div className="flex items-center gap-2.5 px-2 pb-3">
          <h3 id="etapas-titulo" className="font-[family-name:var(--font-sora)] text-[17px] font-semibold">{t("Etapas")}</h3>
          <span className="rounded-md bg-surface-elevated px-1.5 py-0.5 text-xs font-bold text-text-muted" data-testid="etapas-contador">{lista.length}</span>
          <span className="flex-1" />
          <Button variant="secondary" size="sm" data-testid="nova-etapa" onClick={() => setNova(true)}>
            <Plus size={16} aria-hidden />
            {t("Nova etapa")}
          </Button>
        </div>
        <div id="etapas-lista" ref={rolagem} className="min-h-0 flex-1 overflow-auto p-0.5" role="list">
          {lista.map((e, i) => {
            const ehAtiva = e.key === ativa?.key;
            return (
              <div
                key={e.key}
                role="listitem"
                draggable
                data-ativa={ehAtiva}
                data-testid={`etapa-${e.id ?? e.key}`}
                onDragStart={(ev) => {
                  arrastando.current = e.key;
                  ev.dataTransfer.setData("text/plain", e.key);
                }}
                onDragOver={(ev) => {
                  ev.preventDefault();
                  setSobre(e.key);
                }}
                onDragLeave={() => setSobre((s) => (s === e.key ? null : s))}
                onDrop={(ev) => {
                  ev.preventDefault();
                  setSobre(null);
                  if (arrastando.current) setR((x) => reposicionar(x, arrastando.current!, e.key));
                  arrastando.current = null;
                }}
                onDragEnd={() => {
                  arrastando.current = null;
                  setSobre(null);
                }}
                className={cn(
                  "flex h-[clamp(42px,calc(10dvh-35px),58px)] min-h-11 cursor-grab items-center gap-1.5 rounded-[10px] border border-transparent pr-2.5 pl-1.5 text-[13px] text-text-muted hover:bg-bg",
                  ehAtiva && "bg-[var(--color-accent-soft)] text-text",
                  sobre === e.key && "border-t-2 border-t-text",
                )}
              >
                <DotsSixVertical size={18} className="shrink-0 opacity-60" aria-hidden />
                <span className="w-5 shrink-0 text-center text-xs tabular-nums">{i + 1}</span>
                <button
                  type="button"
                  className={cn("flex h-full min-w-0 flex-1 items-center gap-2 text-left font-[550] text-text", ehAtiva && "font-extrabold")}
                  title={e.name}
                  aria-current={ehAtiva ? "true" : undefined}
                  onClick={() => {
                    setAtivaKey(e.key);
                    setDetalhe(true);
                  }}
                >
                  <i aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: e.color }} />
                  <span className="truncate">{e.name || t("(sem nome)")}</span>
                </button>
                {mudadoPorAgente(e.autoria) ? (
                  <span data-autoria="ai" title={t("alterado pelo assistente")} className="inline-flex shrink-0 items-center text-accent-text">
                    <Robot size={14} aria-hidden />
                    <span className="sr-only">{t("alterado pelo assistente")}</span>
                  </span>
                ) : null}
                {e.is_won || e.is_lost ? <Flag size={16} aria-label={e.is_won ? t("Etapa de ganho") : t("Etapa de perda")} /> : null}
                {ehAtiva ? <CaretRight size={16} aria-hidden /> : null}
              </div>
            );
          })}
        </div>
        <div className="mt-1.5 border-t border-border pt-1.5">
          <button
            type="button"
            className="flex w-full items-center justify-center gap-2 rounded-[10px] p-2.5 text-sm text-text-muted hover:bg-bg"
            data-testid="etapas-arquivadas"
            onClick={() => setArquivadasAbertas(true)}
          >
            <Archive size={18} aria-hidden />
            {t("Arquivadas")} ({arquivadas(r).filter((e) => !(e.id && r.exclusoes.includes(e.id))).length})
          </button>
        </div>
      </section>

      {ativa ? (
        <EditorDaEtapa
          ctx={ctx}
          etapa={ativa}
          posicao={posicao}
          total={lista.length}
          externas={externasDaAtiva.map((x) => `${x.pipeline_name} · ${t(ROTULO_DO_PASSO[x.momento as keyof typeof ROTULO_DO_PASSO] ?? x.momento)}`)}
          voltar={() => setDetalhe(false)}
          aoPapel={(p) => pedirPapel(ativa, p)}
          aoSair={() => setSaida(ativa)}
        />
      ) : (
        <section id="etapa-editor" className="rounded-[14px] border border-border bg-surface p-6 text-sm text-text-muted">{t("Este funil não tem etapas ativas.")}</section>
      )}

      <Dialog open={nova} onOpenChange={(a) => !a && setNova(false)}>
        <DialogContent className="max-w-[460px]">
          <form
            onSubmit={(ev) => {
              ev.preventDefault();
              adicionar();
            }}
          >
            <DialogHeader>
              <DialogTitle>{t("Nova etapa")}</DialogTitle>
              <DialogDescription>{t("Ela entra no fim do funil. Você pode reordenar depois.")}</DialogDescription>
            </DialogHeader>
            <label className="mt-4 block text-sm font-semibold" htmlFor="nova-etapa-nome">{t("Nome da etapa")}</label>
            <Input id="nova-etapa-nome" data-testid="nova-etapa-nome" autoFocus value={nomeNova} maxLength={80} placeholder={t("Ex. Proposta enviada")} onChange={(e) => setNomeNova(e.target.value)} className="mt-1.5" />
            <DialogFooter className="mt-5 gap-2">
              <Button type="button" variant="secondary" onClick={() => setNova(false)}>{t("Cancelar")}</Button>
              <Button type="submit" data-testid="nova-etapa-criar" disabled={!nomeNova.trim()}>{t("Adicionar ao fim")}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={transferir !== null} onOpenChange={(a) => !a && setTransferir(null)}>
        <DialogContent className="max-w-[460px]">
          <DialogHeader>
            <DialogTitle>{t("Transferir função?")}</DialogTitle>
            <DialogDescription data-testid="transferir-texto">
              {transferir ? textoDaTransferencia(ctx, transferir.etapa, transferir.papel, t) : null}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-4 gap-2">
            <Button variant="secondary" onClick={() => setTransferir(null)}>{t("Cancelar")}</Button>
            <Button data-testid="transferir-confirmar" onClick={confirmarPapel}>{t("Transferir")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <SaidaDeEtapa ctx={ctx} etapa={saida} fechar={() => setSaida(null)} aoSelecionar={setAtivaKey} />

      <Dialog open={arquivadasAbertas} onOpenChange={setArquivadasAbertas}>
        <DialogContent className="max-w-[460px]">
          <DialogHeader>
            <DialogTitle>{t("Etapas arquivadas")}</DialogTitle>
            <DialogDescription>{t("Restaurar traz a etapa de volta ao fim do funil, com seus dados.")}</DialogDescription>
          </DialogHeader>
          <div className="mt-3 max-h-[48vh] overflow-auto">
            {arquivadas(r).filter((e) => !(e.id && r.exclusoes.includes(e.id))).length === 0 ? (
              <p className="py-4 text-sm text-text-muted">{t("Nenhuma etapa arquivada neste funil.")}</p>
            ) : (
              arquivadas(r)
                .filter((e) => !(e.id && r.exclusoes.includes(e.id)))
                .map((e) => (
                  <div key={e.key} className="flex items-center gap-2 border-b border-border py-2 last:border-0" data-testid={`arquivada-${e.id ?? e.key}`}>
                    <i aria-hidden className="size-2.5 rounded-full" style={{ backgroundColor: e.color }} />
                    <span className="min-w-0 flex-1 truncate text-sm">{e.name}</span>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setR((x) => ({
                          ...x,
                          // restaurar = volta ao FIM da lista; a transferência de leads pendente some junto
                          etapas: [...x.etapas.filter((y) => y.key !== e.key), { ...e, archived: false }],
                          transferencias: x.transferencias.filter((tr) => tr.stageKey !== e.key),
                        }));
                        setAtivaKey(e.key);
                        setArquivadasAbertas(false);
                      }}
                    >
                      {t("Restaurar")}
                    </Button>
                  </div>
                ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function textoDaTransferencia(ctx: Contexto, etapa: EtapaRascunho, papel: Papel, t: (s: string) => string): string {
  const outra = ctx.r.etapas.find((e) => e.key !== etapa.key && !e.archived && (papel === "won" ? e.is_won : e.is_lost));
  const funcao = papel === "won" ? t("ganho") : t("perda");
  const atual = papelDe(etapa);
  return `${t("A função de")} ${funcao} ${t("passa de")} «${outra?.name ?? "—"}» ${t("para")} «${etapa.name}». ${t("A etapa anterior")} ${
    atual !== "nenhum" ? `${t("assume a função de")} ${atual === "won" ? t("ganho") : t("perda")}` : t("volta a ser uma etapa comum")
  }.`;
}

function EditorDaEtapa({
  ctx,
  etapa,
  posicao,
  total,
  externas,
  voltar,
  aoPapel,
  aoSair,
}: {
  ctx: Contexto;
  etapa: EtapaRascunho;
  posicao: number;
  total: number;
  externas: string[];
  voltar: () => void;
  aoPapel: (p: Papel) => void;
  aoSair: () => void;
}) {
  const t = useT();
  const { setR } = ctx;
  const taxas = useTaxasDasEtapas(ctx.funilId);
  const corpo = taxas.data && Array.isArray(taxas.data.taxas) ? taxas.data : null;
  const taxa = etapa.id && corpo ? (corpo.taxas.find((x) => x.etapa_id === etapa.id) ?? null) : null;
  const tempo = etapa.id && corpo?.tempo_na_etapa ? (corpo.tempo_na_etapa.etapas.find((x) => x.etapa_id === etapa.id) ?? null) : null;
  const edita = (patch: Partial<EtapaRascunho>) =>
    setR((x) => ({ ...x, etapas: x.etapas.map((e) => (e.key === etapa.key ? { ...e, ...patch } : e)) }));
  const fixa = etapa.is_won || etapa.is_lost;
  const regrasQueApontam = regrasQueApontamPara(ctx.r, ctx.funilId, etapa.key);
  const stat = (rotulo: string, valor: string) => (
    <div className="flex-1 px-4 not-first:border-l not-first:border-border">
      <strong className="font-[family-name:var(--font-sora)] text-[19px] font-semibold">{valor}</strong>
      <small className="mt-0.5 block text-xs text-text-muted">{rotulo}</small>
    </div>
  );
  const bloco = "border-b border-border p-5 last:border-0 sm:px-6";
  return (
    <section id="etapa-editor" className="min-h-0 overflow-auto rounded-[14px] border border-border bg-surface" aria-label={t("Configurar etapa")} data-testid={`editor-${etapa.id ?? etapa.key}`}>
      <div className={bloco}>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="icon" className="lg:hidden" aria-label={t("Voltar às etapas")} onClick={voltar}>
            <List size={18} aria-hidden />
          </Button>
          <h3 className="font-[family-name:var(--font-sora)] text-[17px] font-semibold">{t("Configurar etapa")}</h3>
          <span className="rounded-md bg-surface-elevated px-1.5 py-0.5 text-xs font-bold text-text-muted">{posicao + 1} {t("de")} {total}</span>
          <span className="flex-1" />
          <Button variant="ghost" size="icon" aria-label={t("Mover para cima")} data-testid={`subir-${etapa.id ?? etapa.key}`} disabled={posicao === 0} onClick={() => setR((x) => moverEtapa(x, etapa.key, -1))}>
            <CaretUp size={18} aria-hidden />
          </Button>
          <Button variant="ghost" size="icon" aria-label={t("Mover para baixo")} data-testid={`descer-${etapa.id ?? etapa.key}`} disabled={posicao === total - 1} onClick={() => setR((x) => moverEtapa(x, etapa.key, 1))}>
            <CaretDown size={18} aria-hidden />
          </Button>
          <span className="h-5 w-px bg-border" aria-hidden />
          <Button variant="ghost" size="icon" aria-label={t("Arquivar etapa")} data-testid={`arquivar-${etapa.id ?? etapa.key}`} disabled={fixa} title={fixa ? t("Transfira a função de ganho ou perda antes.") : undefined} onClick={aoSair}>
            <Archive size={18} aria-hidden />
          </Button>
        </div>
        <div className="mt-4 grid items-end gap-4 sm:grid-cols-[1.3fr_1fr]">
          <div>
            <label className="text-sm font-semibold" htmlFor={idDoCampoDaEtapa(etapa.key, "nome")}>{t("Nome da etapa")}</label>
            <div className="mt-1.5 flex items-center gap-2">
              <CorDaEtapa cor={etapa.color} aoEscolher={(c) => edita({ color: c })} />
              <Input
                id={idDoCampoDaEtapa(etapa.key, "nome")}
                data-testid={`nome-${etapa.id ?? etapa.key}`}
                value={etapa.name}
                maxLength={80}
                aria-invalid={!etapa.name.trim() || undefined}
                onChange={(e) => edita({ name: e.target.value })}
                className="min-w-0 flex-1"
              />
            </div>
          </div>
          <div>
            <label className="text-sm font-semibold" htmlFor={idDoCampoDaEtapa(etapa.key, "papel")}>{t("Função da etapa")}</label>
            <Select value={papelDe(etapa)} onValueChange={(v) => aoPapel(v as Papel)}>
              <SelectTrigger id={idDoCampoDaEtapa(etapa.key, "papel")} className="mt-1.5" data-testid={`papel-${etapa.id ?? etapa.key}`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(["nenhum", "won", "lost"] as const)
                  .filter((p) => p !== "nenhum" || papelDe(etapa) === "nenhum")
                  .map((p) => (
                    <SelectItem key={p} value={p}>{t(ROTULO_DO_PAPEL[p])}</SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        {fixa ? (
          <p className="mt-3 text-[13px] leading-relaxed text-text-muted">
            {t("Cada funil precisa de uma etapa de ganho e uma de perda. Para arquivar esta etapa, transfira a função selecionando outra etapa na lista.")}
          </p>
        ) : null}
      </div>

      <div className={bloco}>
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <div className="text-[15px] font-bold">{t("Chance de fechamento")}</div>
            <p className="mt-1 text-[13px] leading-relaxed text-text-muted">{t("Probabilidade de um lead nesta etapa virar venda.")}</p>
          </div>
          <div className="flex items-center gap-1.5 text-[13px] text-text-muted">
            <Input
              id={idDoCampoDaEtapa(etapa.key, "chance")}
              data-testid={`probabilidade-${etapa.id ?? etapa.key}`}
              type="number"
              min={0}
              max={100}
              step={1}
              inputMode="numeric"
              className="w-[76px]"
              placeholder={fixa ? (etapa.is_won ? "100" : "0") : "—"}
              disabled={fixa}
              value={fixa ? "" : etapa.chance}
              aria-label={t("Chance de fechamento")}
              onChange={(e) => edita({ chance: e.target.value })}
            />
            %
          </div>
        </div>
        <div className="mt-4 flex rounded-[10px] bg-bg py-3.5" data-testid={`medidas-${etapa.id ?? etapa.key}`}>
          {stat(t("Leads na etapa"), String(etapa.leads))}
          {stat(t("Tempo mediano"), tempo && tempo.quantidade > 0 && tempo.horas_mediana !== null ? `${tempo.horas_mediana.toLocaleString("pt-BR")} h` : "—")}
          {stat(t("Encerrados"), taxa ? String(taxa.total) : "—")}
          {stat(t("Ganhos"), taxa && taxa.total > 0 && taxa.percentual !== null ? `${taxa.ganhos} (${taxa.percentual}%)` : "—")}
        </div>
        {corpo && taxa && !fixa ? (
          <div className="mt-2.5 space-y-1.5">
            <p className="text-[13px] leading-relaxed text-text-muted" data-testid={`taxa-${etapa.id}`}>
              {fraseDaTaxa(taxa, t)} {periodoDaTaxa(corpo.inicio, corpo.fim, t)}
              {corpo.truncado ? ` ${t("Amostra limitada: este número cobre só parte do período.")}` : ""}
            </p>
            {taxa.sugestao !== null ? (
              <Button variant="outline" size="sm" data-testid={`usar-taxa-${etapa.id}`} onClick={() => edita({ chance: String(taxa.sugestao) })}>
                {t("Usar {chance}%?").replace("{chance}", String(taxa.sugestao))}
              </Button>
            ) : null}
          </div>
        ) : null}
        {tempo && !fixa && fraseDeTempoNaEtapa(tempo, t) ? (
          <p className="mt-1.5 text-[13px] leading-relaxed text-text-muted" data-testid={`tempo-etapa-${etapa.id}`}>
            {fraseDeTempoNaEtapa(tempo, t)}
          </p>
        ) : null}
      </div>

      <div className={bloco}>
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <div className="text-[15px] font-bold">{t("Janela do esfriando")}</div>
            <p className="mt-1 text-[13px] leading-relaxed text-text-muted">{t("Deixe em branco para usar o padrão de 24 horas.")}</p>
          </div>
          <div className="flex items-center gap-1.5 text-[13px] text-text-muted">
            <Input id={idDoCampoDaEtapa(etapa.key, "dias")} data-testid={`janela-dias-${etapa.id ?? etapa.key}`} type="number" min={0} step={1} inputMode="numeric" className="w-[72px]" placeholder="0" aria-label={t("Dias")} value={etapa.dias} onChange={(e) => edita({ dias: e.target.value })} />
            {t("dias")}
            <Input data-testid={`janela-horas-${etapa.id ?? etapa.key}`} type="number" min={0} max={23} step={1} inputMode="numeric" className="w-[72px]" placeholder="0" aria-label={t("Horas")} value={etapa.horas} onChange={(e) => edita({ horas: e.target.value })} />
            {t("horas")}
          </div>
        </div>
      </div>

      <div className={bloco}>
        <label className="flex cursor-pointer items-center gap-3">
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-bold">{t("Avisar a equipe na Central")}</span>
            <small className="mt-0.5 block text-[13px] text-text-muted">{t("Enviar um aviso quando um lead entrar nesta etapa.")}</small>
          </span>
          <Switch
            checked={etapa.avisar}
            onCheckedChange={(v) => edita({ avisar: v })}
            aria-label={`${t("Avisar a equipe na Central quando um lead entrar em")} «${etapa.name}»`}
            data-testid={`avisar-${etapa.id ?? etapa.key}`}
          />
        </label>
        <SeloDeAutoria kind={etapa.autoria} em={etapa.autoriaEm} className={`etapa-autoria-${etapa.id}`} />
        {regrasQueApontam.length > 0 || externas.length > 0 ? (
          <p className="mt-3 text-[13px] leading-relaxed text-text-muted" data-testid={`passos-de-${etapa.id ?? etapa.key}`}>
            {t("Destino do agente nesta etapa")}:{" "}
            {[...regrasQueApontam.map((g) => t(ROTULO_DO_PASSO[g.momento])), ...externas].join(", ")}.
          </p>
        ) : null}
      </div>
    </section>
  );
}

function CorDaEtapa({ cor, aoEscolher }: { cor: string; aoEscolher: (c: string) => void }) {
  const t = useT();
  const [aberto, setAberto] = useState(false);
  return (
    <Popover open={aberto} onOpenChange={setAberto}>
      <PopoverTrigger asChild>
        <button type="button" aria-label={t("Cor da etapa")} title={t("Cor da etapa")} className="grid h-10 w-11 shrink-0 place-items-center rounded-[10px] border border-(--ui-control-border) hover:border-(--ui-control-border-hover)">
          <i aria-hidden className="size-5 rounded-full" style={{ backgroundColor: cor }} />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-2">
        <div className="grid grid-cols-5 gap-1.5">
          {PALETA_DE_ETAPAS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={c}
              aria-pressed={c.toLowerCase() === cor.toLowerCase()}
              className="size-6 rounded-full border-2 border-transparent aria-pressed:border-text"
              style={{ backgroundColor: c }}
              onClick={() => {
                setAberto(false);
                aoEscolher(c);
              }}
            />
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/**
 * «Arquivar etapa?» → [Excluir de vez] [Cancelar] [Arquivar] → «Excluir etapa de vez?».
 *
 * Nada aqui grava: confirmar PREPARA a operação no rascunho; só «Salvar alterações» a efetiva
 * (e o servidor confere de novo permissões, contagem de leads e estado dos destinos).
 */
function SaidaDeEtapa({
  ctx,
  etapa,
  fechar,
  aoSelecionar,
}: {
  ctx: Contexto;
  etapa: EtapaRascunho | null;
  fechar: () => void;
  aoSelecionar: (k: string) => void;
}) {
  const t = useT();
  const { r, setR } = ctx;
  const [passo, setPasso] = useState<"primeiro" | "excluir">("primeiro");
  const [funilId, setFunilId] = useState(ctx.funilId);
  const [destinoKey, setDestinoKey] = useState("");
  const [nome, setNome] = useState("");
  const aberto = etapa !== null;

  // Cada abertura começa do zero: nada de destino ou texto de uma etapa anterior.
  useEffect(() => {
    if (etapa) {
      setPasso("primeiro");
      setFunilId(ctx.funilId);
      setDestinoKey("");
      setNome("");
    }
  }, [etapa?.key, ctx.funilId]); // eslint-disable-line react-hooks/exhaustive-deps

  const destino = useEtapasDoDestino(ctx, funilId, etapa?.key);
  const escolhida = destino.etapas.find((e) => e.key === destinoKey) ?? null;
  const temLeads = (etapa?.leads ?? 0) > 0;
  const externas = etapa?.id ? ctx.config.externas.filter((x) => x.stage_id === etapa.id) : [];
  const regras = etapa ? regrasQueApontamPara(r, ctx.funilId, etapa.key) : [];
  const bloqueio = externas.length
    ? `${t("Revise primeiro as regras de destino em")} ${[...new Set(externas.map((x) => x.pipeline_name))].join(", ")}.`
    : null;
  // Destino de ganho/perda aplica as regras do funil de destino: sem motivo, sem fechamento.
  const exigeMotivo =
    escolhida && destino.funil
      ? (escolhida.is_won && destino.funil.won_reason_required) || (escolhida.is_lost && destino.funil.lost_reason_required)
      : false;
  const destinoValido = !temLeads || (escolhida !== null && !exigeMotivo);

  function preparar(modo: "arquivar" | "excluir") {
    if (!etapa) return;
    setR((x) => {
      let prox = semRegrasPara(x, ctx.funilId, etapa.key);
      prox = {
        ...prox,
        etapas: prox.etapas.map((e) => (e.key === etapa.key ? { ...e, archived: true } : e)),
        exclusoes: modo === "excluir" && etapa.id ? [...prox.exclusoes.filter((i) => i !== etapa.id), etapa.id] : prox.exclusoes.filter((i) => i !== etapa.id),
        transferencias: [
          ...prox.transferencias.filter((tr) => tr.stageKey !== etapa.key),
          ...(temLeads ? [{ stageKey: etapa.key, destPipelineId: funilId, destStageKey: destinoKey }] : []),
        ],
      };
      // Etapa nova (ainda não gravada) que sai some do rascunho de vez.
      if (!etapa.id) prox = { ...prox, etapas: prox.etapas.filter((e) => e.key !== etapa.key), transferencias: prox.transferencias.filter((tr) => tr.stageKey !== etapa.key) };
      return prox;
    });
    const primeira = ativas(r).find((e) => e.key !== etapa.key);
    if (primeira) aoSelecionar(primeira.key);
    fechar();
  }

  const seletor = temLeads ? (
    <div className="mt-4 rounded-xl bg-bg p-3.5 text-sm" data-testid="saida-transferencia">
      <strong>{t("Mover")} {contagemDeNegocios(etapa?.leads ?? 0, t)} {t("para")}</strong>
      <div className="mt-2 grid gap-3">
        <SeletorDeDestino
          ctx={ctx}
          funilId={funilId}
          etapaKey={destinoKey}
          excluirKey={etapa?.key}
          aoMudarFunil={(id) => {
            setFunilId(id);
            setDestinoKey("");
          }}
          aoMudarEtapa={setDestinoKey}
          rotuloFunil={t("Funil de destino")}
          rotuloEtapa={t("Etapa de destino")}
          idFunil="saida-funil"
          idEtapa="saida-etapa"
        />
      </div>
      <small className="mt-2 block text-[13px] text-text-muted" aria-live="polite">
        {destino.etapas.length === 0 && !destino.carregando
          ? t("Sem etapas disponíveis. Escolha outro funil.")
          : exigeMotivo
            ? t("Este destino fecha o lead e o funil exige motivo, que não pode ser inventado. Escolha outra etapa.")
            : escolhida?.is_won || escolhida?.is_lost
              ? `${t("Atenção: o destino é uma etapa de")} ${escolhida.is_won ? t("ganho") : t("perda")} — ${t("os leads serão encerrados.")}`
              : t("Os leads serão movidos sem criar cópias.")}
      </small>
    </div>
  ) : null;

  return (
    <Dialog open={aberto} onOpenChange={(a) => !a && fechar()}>
      <DialogContent className="max-w-[480px]" data-testid="saida-da-etapa">
        {etapa && passo === "primeiro" ? (
          <>
            <DialogHeader>
              <DialogTitle>{t("Arquivar etapa?")}</DialogTitle>
              <DialogDescription asChild>
                <div className="space-y-2 text-[13px] leading-relaxed">
                  <p>
                    <strong>{etapa.name}</strong> · {contagemDeNegocios(etapa.leads, t)} {t("nesta etapa.")}
                  </p>
                  <p>{t("Arquivar preserva o histórico e você poderá restaurá-la em Arquivadas. Excluir de vez não pode ser desfeito.")}</p>
                  {regras.length > 0 ? (
                    <p>{t("Os destinos do agente vinculados passarão para “Não mover o card”")}: {regras.map((g) => t(ROTULO_DO_PASSO[g.momento])).join(", ")}.</p>
                  ) : null}
                  <p className="text-text-muted">{t("Nada é gravado agora: use «Salvar alterações» para efetivar.")}</p>
                  {bloqueio ? <p className="text-warning-fg" role="alert" data-testid="saida-bloqueio">{bloqueio}</p> : null}
                </div>
              </DialogDescription>
            </DialogHeader>
            {seletor}
            <DialogFooter className="mt-5 gap-2 sm:items-center sm:justify-between sm:space-x-0">
              <Button variant="destructive" data-testid="saida-excluir" disabled={!!bloqueio} onClick={() => setPasso("excluir")}>
                {t("Excluir de vez")}
              </Button>
              <span className="flex gap-2">
                <Button variant="secondary" onClick={fechar}>{t("Cancelar")}</Button>
                <Button data-testid="saida-arquivar" disabled={!!bloqueio || !destinoValido} onClick={() => preparar("arquivar")}>
                  {t("Arquivar")}
                </Button>
              </span>
            </DialogFooter>
          </>
        ) : null}
        {etapa && passo === "excluir" ? (
          <>
            <DialogHeader>
              <DialogTitle>{t("Excluir etapa de vez?")}</DialogTitle>
              <DialogDescription>
                {t("A etapa")} <strong>{etapa.name}</strong> {t("será excluída ao salvar as alterações e não poderá ser restaurada em Arquivadas.")}
              </DialogDescription>
            </DialogHeader>
            {seletor}
            <label className="mt-4 block text-sm font-semibold" htmlFor="saida-nome">
              {t("Digite")} <strong>{etapa.name}</strong> {t("para confirmar")}
            </label>
            <Input id="saida-nome" data-testid="saida-nome" autoComplete="off" value={nome} onChange={(e) => setNome(e.target.value)} className="mt-1.5" />
            <DialogFooter className="mt-5 gap-2">
              <Button variant="secondary" onClick={fechar}>{t("Cancelar")}</Button>
              <Button variant="destructive" data-testid="saida-excluir-confirmar" disabled={nome.trim() !== etapa.name.trim() || !destinoValido} onClick={() => preparar("excluir")}>
                {t("Excluir de vez")}
              </Button>
            </DialogFooter>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

