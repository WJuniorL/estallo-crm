"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useRouter } from "@/hooks/navegacao/useRouter";
import { useT } from "@/hooks/i18n/useT";
import { useQueryClient } from "@tanstack/react-query";
import { chaveDoQuadro, useBoard } from "@/hooks/kanban/useBoard";

function formatError(err: unknown, t: (texto: string) => string): string {
  if (err instanceof Error) return err.message;
  if (err && typeof err === "object") {
    const obj = err as { message?: unknown; code?: unknown; details?: unknown; hint?: unknown };
    if (typeof obj.message === "string") {
      return obj.message;
    }
    try {
      return JSON.stringify(err);
    } catch {
      return t("Erro desconhecido");
    }
  }
  return String(err);
}
import { KanbanBoard, BoardSkeleton } from "@/components/kanban/KanbanBoard";
import { ListaDoFunil } from "@/components/kanban/ListaDoFunil";
import { FilterBar } from "@/components/kanban/FilterBar";
import { BotaoFixarFunil } from "@/components/kanban/BotaoFixarFunil";
import { useFunisFixados } from "@/hooks/kanban/useFunisFixados";
import { BulkActionBar } from "@/components/kanban/BulkActionBar";
import { useExportarLeads } from "@/components/kanban/ExportarLeads";
import { NewLeadDialog } from "@/components/kanban/NewLeadDialog";
import { ImportarLeads } from "@/app/app/kanban/_components/ImportarLeads";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatSomaPorMoeda, formatValorDoNegocio, MOEDA_PADRAO, somaPorMoeda } from "@/lib/money";
import { DotsThree, DownloadSimple, Kanban, List, Plus, UploadSimple } from "@/lib/ui/icons";
import type { LeadFilters } from "@/lib/kanban/filters";
import { applyFilters, filtersFromParams, filtersToParams } from "@/lib/kanban/filters";
import { ordenacaoDaUrl, type OrdenacaoDoFunil } from "@/lib/kanban/ordenacao";
import { categoriaDoMotivo } from "@/lib/leads/motivos-de-perda-do-funil";
import { ROLE_RANK, type Role } from "@/lib/auth/types";

export function PipelinePageClient({
  pipelineId,
  initialName,
  role,
  funis,
}: {
  pipelineId: string;
  initialName: string;
  role: Role;
  /**
   * Os funis vivos da organização (`id` + `name`, na ordem da lista) — a MESMA
   * partição da tela de Funis. É o que alimenta o seletor de troca rápida do
   * cabeçalho; sem ele o quadro não sabe que existem outros funis.
   */
  funis: Array<{ id: string; name: string }>;
}) {
  const t = useT();
  const { data, isLoading, error, pulses, realtimeStatus, seguranca } = useBoard(pipelineId);
  const qc = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const filters = useMemo(() => filtersFromParams(searchParams), [searchParams]);
  const ordenacao = ordenacaoDaUrl(searchParams.get("ordem"));
  const escreverUrl = useCallback(
    (next: LeadFilters, ordem: OrdenacaoDoFunil) => {
      const p = new URLSearchParams(filtersToParams(next));
      if (ordem !== "manual") p.set("ordem", ordem);
      const qs = p.toString();
      // History API nativa, e não `router.replace`: esta página é dinâmica, e o
      // router relia o servidor (sessão, organização, funis) a cada filtro. O
      // Next sincroniza `useSearchParams` com o `replaceState` sem ida à rede.
      window.history.replaceState(null, "", qs ? `${pathname}?${qs}` : pathname);
    },
    [pathname],
  );
  const setFilters = useCallback(
    (next: LeadFilters) => escreverUrl(next, ordenacao),
    [escreverUrl, ordenacao],
  );
  const setOrdenacao = useCallback(
    (ordem: OrdenacaoDoFunil) => escreverUrl(filters, ordem),
    [escreverUrl, filters],
  );
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [newStage, setNewStage] = useState<string | undefined>();
  const [newOpen, setNewOpen] = useState(false);
  /**
   * A visão do funil (#2770). Quadro é o padrão — é o que todo mundo já
   * conhece, e a aba nova não pode sequestrar a tela de quem só quer mover
   * card. O estado é LOCAL e não vai na URL: diferente do filtro (que é
   * compartilhável e sobrevive a um refresh), a vista é um olhar momentâneo —
   * e o quadro de volta no mesmo lugar onde ficou é o que se espera ao voltar.
   */
  const [visao, setVisao] = useState<"quadro" | "lista">("quadro");

  /**
   * Motivo e categoria da perda (#1537): a categoria NÃO vem no lead — ela é
   * `settings.lost_reasons` do funil, que o payload do quadro já traz. O
   * resolvedor é o MESMO que o relatório usa (`categoriaDoMotivo`), para o
   * filtro e o relatório nunca dizerem coisas diferentes.
   */
  const categoriaDo = useMemo(() => {
    const settings = data?.pipeline.settings;
    return (motivo: string) => categoriaDoMotivo(motivo, settings);
  }, [data?.pipeline.settings]);
  const filteredLeads = useMemo(
    () => (data ? applyFilters(data.leads, filters, { categoriaDo }) : []),
    [data, filters, categoriaDo],
  );
  // NÃO é a conta do FilterBar: o seletor de filtro lista as três caixas
  // (`marcadoresDoCard`: negócio, contato e conversa), e esta lista, a da tag em
  // lote, só `lead.tags` — é lá que a ação em lote grava (#852). O `useMemo` é o
  // mesmo cuidado de lá: solta no corpo, a conta roda em toda renderização
  // e devolve um array NOVO a cada vez. E esta página re-renderiza a cada tecla
  // da busca (o debounce do FilterBar mexe na query string) e a cada mudança de
  // seleção de card.
  const tagsDoQuadro = useMemo(
    () => [...new Set((data?.leads ?? []).flatMap((l) => l.tags))].sort(),
    [data?.leads],
  );
  const nomeAtual = data?.pipeline.name ?? initialName;
  // O resumo do cabeçalho conta o que está na tela (já filtrado), por moeda — a
  // mesma régua do total da coluna.
  const totaisDoFunil = useMemo(
    () =>
      somaPorMoeda(
        filteredLeads,
        (l) => l.value_cents,
        (l) => l.currency ?? MOEDA_PADRAO,
      ),
    [filteredLeads],
  );
  const valorTotal = [...totaisDoFunil.values()].some((c) => c > 0)
    ? formatSomaPorMoeda(totaisDoFunil, formatValorDoNegocio)
    : null;
  const [importOpen, setImportOpen] = useState(false);
  const exportacao = useExportarLeads(
    pipelineId,
    filteredLeads.length !== (data?.leads.length ?? 0) ? filteredLeads.map((l) => l.id) : undefined,
  );
  // Espelha o `requireRole("agent")` de `/api/v1/leads/import` e de `/export`.
  const podeImportarEExportar = ROLE_RANK[role] >= ROLE_RANK.agent;
  // Funil fixado no menu leva o nome de quando foi fixado; abrir o quadro o atualiza.
  const { renomear: renomearFixado } = useFunisFixados();
  useEffect(() => {
    if (data?.pipeline.name) renomearFixado({ id: pipelineId, nome: data.pipeline.name });
  }, [data?.pipeline.name, pipelineId, renomearFixado]);
  // Um funil só = nada para trocar: o seletor seria ruído permanente.
  const podeTrocar = funis.length > 1;

  return (
    <div
      // O QUADRO CABE NA TELA. A página rolava com a janela: o quadro media o
      // que media a coluna mais comprida, e a barra de rolagem horizontal ficava
      // no pé dele — com uma etapa cheia, era preciso descer até o fim para
      // conseguir andar para o lado, e no caminho o nome da etapa sumia do alto.
      // Com a altura da área visível (100dvh menos a barra do topo, h-14, e o
      // padding do <main>), quem rola é o quadro: a barra horizontal fica sempre
      // no pé da tela e o cabeçalho de cada etapa fica preso em cima. O piso de
      // 28rem é para tela baixa demais, onde a página volta a rolar.
      //
      // ⚠️ A PARCELA DE BAIXO VEM DO CONTRATO, e era um `3rem` literal.
      //
      // Aquele literal era a segunda metade do `p-6` do `<main>` escrita à mão,
      // e ela não sabia de nenhuma peça fixa no rodapé. Com a barra de abas do
      // celular (`components/shell/BarraInferior.tsx`, 56px mais a área segura),
      // o quadro media 48px a mais do que tinha e o fim dele — justamente onde
      // mora a barra de rolagem horizontal, a razão desta linha existir —
      // passava a correr POR BAIXO das abas.
      //
      // `max(var(--space-6), var(--rodape-ocupado, 0px))` é a mesma fórmula do
      // `components/inbox/InboxLayout.tsx`, e é o que o gate
      // `tests/unit/altura-fixa-le-a-reserva-do-rodape.test.ts` cobra: altura
      // fixa não desconta número próprio, lê a reserva.
      className="flex h-[calc(100dvh-var(--faixas-topo,0px)-3.5rem-var(--space-6)-max(var(--space-6),var(--rodape-ocupado,0px)))] min-h-[28rem] flex-col gap-3"
      // OBSERVÁVEL de propósito, e é a razão de existir desta linha: "a
      // assinatura morreu" e "nada aconteceu" produzem o MESMO silêncio na
      // tela, e sem este valor nem o produto nem o teste conseguem separar as
      // duas famílias de causa. Com ele, quem investiga olha DURANTE a rodada
      // que falha: `subscribed` manda procurar a montante (entrega, filtro, ou
      // o evento nunca saiu); `channel_error`/`timed_out`/`closed` já é a
      // resposta.
      //
      // Ainda NÃO religa — religar é desenho e merece bloco próprio. Isto aqui
      // é só parar de descartar o que já era calculado.
      data-realtime-status={realtimeStatus.toLowerCase()}
      // A rede de segurança fica OBSERVÁVEL pelo mesmo motivo do status do
      // canal: "a entrega morreu" e "nada aconteceu" têm a mesma aparência, que
      // é silêncio. Aqui o número de divergências é a diferença entre os dois —
      // e é o sinal que faltava para uma verificação poder APROVAR, e não só
      // reprovar.
      data-refetch-divergencias={seguranca.divergencias}
      data-refetch-em={seguranca.ultimaVerificacao ?? ""}
    >
      {/* `flex-col` no mobile: nome de funil comprido (é texto livre, sem
          limite curto) + botão na mesma linha sem quebra empurrava o botão pra
          fora da viewport em telas estreitas. De `sm:` pra cima volta a ser
          uma linha só, como sempre foi. */}
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 items-center gap-2">
          {/*
            O TÍTULO É O SELETOR. Com um funil só, `h1` puro (nada para trocar);
            com vários, o gatilho do `Select` veste o título e o `h1` real vai
            para `sr-only` — botão dentro de `h1` é HTML inválido, e sem o `h1`
            o leitor de tela perde o título da página. Trocar zera a query
            string: filtro de um funil aplicado no outro é resultado fantasma.
          */}
          <h1
            className={podeTrocar ? "sr-only" : "min-w-0 truncate text-xl font-bold tracking-tight"}
          >
            {nomeAtual}
          </h1>
          {podeTrocar && (
            <Select
              value={funis.some((f) => f.id === pipelineId) ? pipelineId : undefined}
              onValueChange={(id) => {
                if (id !== pipelineId) router.push(`/app/pipelines/${id}`);
              }}
            >
              <SelectTrigger
                aria-label={`${t("Trocar de funil")}: ${nomeAtual}`}
                data-testid="trocar-funil"
                className="h-auto w-auto max-w-full min-w-0 gap-1.5 border-0 bg-transparent p-0 text-xl font-bold tracking-tight shadow-none focus:ring-1 focus:ring-ring sm:max-w-[28rem] [&>span]:truncate"
              >
                <SelectValue placeholder={nomeAtual} />
              </SelectTrigger>
              <SelectContent>
                {funis.map((f) => (
                  <SelectItem key={f.id} value={f.id} data-testid={`trocar-funil-opcao-${f.id}`}>
                    {f.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <BotaoFixarFunil id={pipelineId} nome={nomeAtual} />
          {/* Resumo sem moldura: some abaixo de `lg` e passa para o menu "⋯". */}
          <div
            className="hidden items-center gap-3 border-l border-border pl-3 text-sm text-text-muted lg:flex"
            data-testid="resumo-do-funil"
          >
            <span>
              <strong className="font-bold text-text tabular-nums">{filteredLeads.length}</strong>{" "}
              {t("leads")}
            </span>
            {valorTotal && (
              <strong className="font-bold text-text tabular-nums">{valorTotal}</strong>
            )}
          </div>
        </div>
        {/*
          A TERCEIRA ABA DO FUNIL (#2770), ao lado do quadro. O seletor fica no
          cabeçalho e não dentro do conteúdo: quem troca de visão está mudando
          COMO olha o funil, e a pergunta é anterior a qualquer filtro ou card.
          Estreitando a tela, os controles perdem o rótulo (ficam com tooltip) e
          o resto vai para o "⋯" — nenhuma função some.
        */}
        <div className="flex w-full min-w-0 flex-wrap items-center justify-end gap-2 md:w-auto md:flex-nowrap">
          <FilterBar
            filters={filters}
            onChange={setFilters}
            leads={data?.leads ?? []}
            settings={data?.pipeline.settings}
            ordenacao={ordenacao}
            // A ordem é do QUADRO; na lista a ordem é a do cabeçalho das colunas.
            onOrdenacao={visao === "quadro" ? setOrdenacao : undefined}
          />
          <SegmentedControl
            ariaLabel={t("Visão do funil")}
            options={[
              {
                value: "quadro",
                label: <span className="hidden 2xl:inline">{t("Quadro")}</span>,
                icon: <Kanban aria-hidden />,
                ariaLabel: t("Quadro"),
                title: t("Quadro"),
                testId: "visao-quadro",
              },
              {
                value: "lista",
                label: <span className="hidden 2xl:inline">{t("Lista")}</span>,
                icon: <List aria-hidden />,
                ariaLabel: t("Lista"),
                title: t("Lista"),
                testId: "visao-lista",
              },
            ]}
            value={visao}
            onValueChange={setVisao}
          />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="icon"
                aria-label={t("Mais opções do funil")}
                title={t("Mais opções do funil")}
                data-testid="funil-mais-opcoes"
              >
                <DotsThree size={18} weight="bold" aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-52">
              <DropdownMenuLabel className="flex flex-col gap-0.5 font-normal lg:hidden">
                <span>
                  <strong className="tabular-nums">{filteredLeads.length}</strong> {t("leads")}
                </span>
                {valorTotal && <strong className="tabular-nums">{valorTotal}</strong>}
              </DropdownMenuLabel>
              <DropdownMenuSeparator className="lg:hidden" />
              {podeImportarEExportar ? (
                <>
                  <DropdownMenuItem
                    data-testid="abrir-importar-leads"
                    onSelect={() => setImportOpen(true)}
                  >
                    <UploadSimple size={16} weight="bold" aria-hidden /> {t("Importar")}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    data-testid="funil-exportar"
                    disabled={exportacao.exportando}
                    title={t("Exporta em CSV os leads deste funil que estão na tela")}
                    onSelect={() => void exportacao.exportar()}
                  >
                    <DownloadSimple size={16} weight="bold" aria-hidden />{" "}
                    {exportacao.exportando ? t("Exportando…") : t("Exportar")}
                  </DropdownMenuItem>
                </>
              ) : (
                <DropdownMenuItem disabled>{t("Sem opções para o seu papel")}</DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            onClick={() => {
              setNewStage(undefined);
              setNewOpen(true);
            }}
            disabled={!data}
            className="shrink-0"
            aria-label={t("Novo Lead")}
            title={t("Novo Lead")}
          >
            <Plus size={16} aria-hidden />
            <span className="hidden sm:inline">{t("Novo Lead")}</span>
          </Button>
        </div>
      </header>
      {podeImportarEExportar && (
        <ImportarLeads
          funis={[{ id: pipelineId, name: nomeAtual }]}
          aberto={importOpen}
          onAbertoChange={setImportOpen}
          aoImportar={() => void qc.invalidateQueries({ queryKey: chaveDoQuadro(pipelineId) })}
        />
      )}
      {data && (
        <NewLeadDialog
          key={`${newStage ?? "padrao"}-${newOpen}`}
          initialStageId={newStage}
          open={newOpen}
          onOpenChange={setNewOpen}
          pipelineId={pipelineId}
          stages={data.stages}
          // #1751: o quadro é a lista que o diálogo confere ANTES de criar —
          // é ela que faz o aviso de negócio duplicado existir sem rede.
          leads={data.leads}
        />
      )}
      {(realtimeStatus === "channel_error" || realtimeStatus === "timed_out") && !error && (
        <p
          role="status"
          data-testid="funil-sem-tempo-real"
          className="rounded-lg border border-border bg-warning-bg px-3 py-1.5 text-xs text-warning-fg"
        >
          {t(
            "Sem conexão em tempo real. O quadro continua verificando e atualiza quando a conexão voltar.",
          )}
        </p>
      )}
      {error ? (
        <div className="rounded-md border border-destructive/30 bg-destructive/10 p-4 text-sm">
          {t("Não consegui carregar este funil:")} {formatError(error, t)}
        </div>
      ) : isLoading || !data ? (
        <BoardSkeleton />
      ) : visao === "lista" ? (
        // A MESMA lista filtrada do quadro: as duas visões olham o mesmo funil,
        // e discordar sobre quem está nele seria pior do que não ter filtro.
        <ListaDoFunil
          pipelineId={pipelineId}
          pipeline={data.pipeline}
          stages={data.stages}
          leads={filteredLeads}
          selectedIds={selectedIds}
          onSelectionChange={setSelectedIds}
        />
      ) : (
        <KanbanBoard
          pipelineId={pipelineId}
          stages={data.stages}
          leads={filteredLeads}
          pulses={pulses}
          pipeline={data.pipeline}
          selectedIds={selectedIds}
          onSelectionChange={setSelectedIds}
          leadInicial={searchParams.get("lead")}
          onAddLead={(stageId) => {
            setNewStage(stageId);
            setNewOpen(true);
          }}
          podeRenomearEtapa={ROLE_RANK[role] >= ROLE_RANK.manager}
          ordenacao={ordenacao}
        />
      )}
      <BulkActionBar
        selectedIds={selectedIds}
        stages={data?.stages ?? []}
        pipelineId={pipelineId}
        vocabulary={data?.pipeline.vocabulary ?? null}
        tagsExistentes={tagsDoQuadro}
        onClear={() => setSelectedIds([])}
      />
    </div>
  );
}
