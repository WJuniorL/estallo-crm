"use client";
import { useEffect, useMemo, useState } from "react";
import { useT } from "@/hooks/i18n/useT";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PontoDaEtiqueta } from "@/components/tags/PontoDaEtiqueta";
import { useUser } from "@/hooks/auth/AuthProvider";
import { useAssignableMembers } from "@/hooks/inbox/useAssignableMembers";
import { useAssignableAgents } from "@/hooks/kanban/useAssignableAgents";
import { useCatalogoDeProdutos } from "@/hooks/leads/useProdutosDoNegocio";
import type { Lead, OwnerKind } from "@/lib/types/leads";
import { marcadoresDoCard } from "@/lib/kanban/marcadores-do-card";
import { OwnerBadge } from "./OwnerBadge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { camposDoFunil } from "@/lib/leads/campos-do-funil";
import type { OrdenacaoDoFunil } from "@/lib/kanban/ordenacao";
import { FadersHorizontal, MagnifyingGlass } from "@/lib/ui/icons";
import {
  FiltroDeCamposPersonalizados,
  IntervaloDeDatas,
  MenuDeOrdenacao,
  SecaoDeFiltro,
} from "./FiltrosDoFunil";
import {
  agentOwnerFilter,
  contarFiltrosAtivos,
  marcadoresDoFiltro,
  parseAgentOwnerFilter,
  type LeadFilters,
} from "@/lib/kanban/filters";
import { categoriaDoMotivo } from "@/lib/leads/motivos-de-perda-do-funil";
import { rotuloDoMotivoDePerda } from "@/lib/schemas/leads";
import { cn } from "@/lib/utils";

interface FilterBarProps {
  filters: LeadFilters;
  onChange: (next: LeadFilters) => void;
  leads: Lead[];
  /**
   * O `settings` do funil do quadro (issue #1537) — é dele que sai a categoria
   * de cada motivo, que não é coluna do lead nem está no card. Sem isto o filtro
   * de categoria não teria o que oferecer.
   */
  settings?: Record<string, unknown>;
  /** A ordem dos cards nas etapas — mora ao lado dos filtros, fora do painel. */
  ordenacao?: OrdenacaoDoFunil;
  onOrdenacao?: (o: OrdenacaoDoFunil) => void;
}

const STATUS_OPTIONS: Array<{ value: NonNullable<LeadFilters["status"]>; label: string }> = [
  { value: "all", label: "Todos" },
  { value: "open", label: "Abertos" },
  { value: "won", label: "Ganhos" },
  { value: "lost", label: "Perdidos" },
];

export function FilterBar({
  filters,
  onChange,
  leads,
  settings,
  ordenacao = "manual",
  onOrdenacao,
}: FilterBarProps) {
  const t = useT();
  const user = useUser();
  const { data: members } = useAssignableMembers(true);
  const { data: agents } = useAssignableAgents(true);
  const [searchInput, setSearchInput] = useState(filters.search ?? "");

  // Debounce search 250ms
  useEffect(() => {
    const t = setTimeout(() => {
      if ((filters.search ?? "") !== searchInput) {
        onChange({ ...filters, search: searchInput });
      }
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput]);

  /**
   * Quem OFERECE lê a MESMA regra de quem FILTRA (`applyFilters`) — ver
   * lib/kanban/marcadores-do-card.ts. Antes eram só `l.tags`, a caixa do
   * negócio: o marcador escrito no CONTATO não aparecia aqui nem casava lá.
   *
   * A varredura alcança o funil inteiro: a rota do quadro devolve todos os
   * cards de uma vez, sem paginar.
   */
  const tagOptions = useMemo(() => {
    const set = new Set<string>();
    for (const l of leads) for (const t of marcadoresDoCard(l)) set.add(t);
    return Array.from(set).sort();
  }, [leads]);

  /**
   * Produtos (0660): só os que algum card do quadro TEM — como as etiquetas, um
   * produto que nenhum negócio carrega nunca acharia nada. O nome vem do catálogo.
   */
  const { data: catalogo } = useCatalogoDeProdutos();
  const produtoOptions = useMemo(() => {
    const ids = new Set<string>();
    for (const l of leads) for (const id of l.produtos_ids ?? []) ids.add(id);
    return (catalogo ?? [])
      .filter((p) => ids.has(p.id))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  }, [leads, catalogo]);
  const produtoLabel = filters.produto
    ? (catalogo?.find((p) => p.id === filters.produto)?.nome ?? t("Produto"))
    : t("Todos");

  const filteredAgentId = parseAgentOwnerFilter(filters.owner);

  /**
   * Responsáveis atribuíveis numa lista única — humanos e agentes ordenados
   * juntos. O dono de um lead é UM campo; quem pode ser dono aparece numa lista
   * só. A distinção é geométrica (avatar), nunca posicional.
   */
  const assignees = useMemo(() => {
    type Row = {
      key: string;
      owner: string;
      name: string;
      kind: OwnerKind;
      version: number | null;
      foto?: string | null;
    };
    const rows: Row[] = [
      ...(members ?? [])
        .filter((m) => m.user_id !== user.id)
        .map((m) => ({
          key: `u:${m.user_id}`,
          owner: m.user_id,
          name: m.full_name ?? t("Sem nome"),
          kind: "user" as OwnerKind,
          version: null,
          foto: m.avatar_url,
        })),
      ...(agents ?? []).map((a) => ({
        key: `a:${a.agent_id}`,
        owner: agentOwnerFilter(a.agent_id),
        name: a.name,
        kind: "ai" as OwnerKind,
        version: a.version_number,
      })),
    ];
    return rows.sort((x, y) => x.name.localeCompare(y.name, "pt-BR"));
  }, [members, agents, user.id, t]);
  const ownerLabel =
    filters.owner === "unassigned"
      ? t("Sem responsável")
      : !filters.owner || filters.owner === "any"
        ? t("Todos")
        : filteredAgentId
          ? (agents?.find((a) => a.agent_id === filteredAgentId)?.name ?? t("Agente"))
          : filters.owner === user.id
            ? t("Eu")
            : (members?.find((m) => m.user_id === filters.owner)?.full_name ?? t("Responsável"));

  const statusLabel = t(
    STATUS_OPTIONS.find((o) => o.value === (filters.status ?? "all"))?.label ?? "Todos",
  );

  // ⚠️ O RÓTULO DO GATILHO RESUME, E NÃO CORTA O FILTRO (#1274). O nome da
  // primeira etiqueta e o resto viram contagem: o que importa na tela é que há
  // filtro com DUAS etiquetas, e não qual é a segunda — ela está no menu, com a
  // caixa marcada. Uma etiqueta só mostra o nome dela, como sempre.
  const marcadoresEscolhidos = marcadoresDoFiltro(filters.tag);
  const tagLabel =
    marcadoresEscolhidos.length === 0
      ? t("Tag: todas")
      : marcadoresEscolhidos.length === 1
        ? `${t("Tag")}: ${marcadoresEscolhidos[0]}`
        : `${t("Tag")}: ${marcadoresEscolhidos[0]} +${marcadoresEscolhidos.length - 1}`;
  const alternaEtiqueta = (tag: string) => {
    const escolhida = marcadoresEscolhidos.includes(tag);
    const proximas = escolhida
      ? marcadoresEscolhidos.filter((m) => m !== tag)
      : [...marcadoresEscolhidos, tag];
    onChange({
      ...filters,
      tag: proximas.length === 0 ? undefined : proximas,
      // O modo só faz sentido com DUAS: `?tag=vip&modo=ou` é um link que não
      // significa nada, e a chave de cache/url mudaria à toa.
      tagMode: proximas.length > 1 ? filters.tagMode : undefined,
    });
  };

  /**
   * Motivo e categoria da perda (issue #1537). As opções vêm do que ESTÁ no
   * quadro, não do cadastro: um motivo que nenhum card tem nunca acharia nada.
   * A categoria resolve pela MESMA régua de quem filtra (`applyFilters` →
   * `categoriaDoMotivo`), porque filtrar por uma regra e mostrar por outra é o
   * defeito que o filtro de marcador já teve.
   */
  const motivosPerdidos = useMemo(() => {
    const set = new Set<string>();
    for (const l of leads) if (l.status === "lost" && l.lost_reason) set.add(l.lost_reason);
    return Array.from(set).sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [leads]);
  const categoriasPerdidas = useMemo(() => {
    const set = new Set<string>();
    for (const motivo of motivosPerdidos) {
      const categoria = categoriaDoMotivo(motivo, settings);
      if (categoria) set.add(categoria);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [motivosPerdidos, settings]);
  /** Escolher um motivo é pedir perdas: com "Abertos" ou "Ganhos" a lista viria vazia. */
  const escolherMotivo = (motivo: string) =>
    onChange({
      ...filters,
      lostReason: motivo,
      status: filters.status === "open" || filters.status === "won" ? "lost" : filters.status,
    });
  /** O caminho de volta da mesma regra: "Abertos"/"Ganhos" soltam o motivo e a categoria. */
  const escolherStatus = (status: NonNullable<LeadFilters["status"]>) =>
    onChange({
      ...filters,
      status,
      ...(status === "open" || status === "won"
        ? { lostReason: undefined, lostCategory: undefined }
        : {}),
    });
  const mostraCategoria =
    !!filters.lostCategory || (filters.status === "lost" && categoriasPerdidas.length > 0);
  // Canônico vira o rótulo traduzido; motivo próprio do funil é dado e sai como está.
  const rotuloDoMotivo = (motivo: string) => {
    const rotulo = rotuloDoMotivoDePerda(motivo);
    return rotulo === motivo ? motivo : t(rotulo);
  };
  const motivoLabel = filters.lostReason ? rotuloDoMotivo(filters.lostReason) : t("Todos");
  const categoriaLabel = filters.lostCategory ?? t("Todas");

  const camposDoQuadro = useMemo(() => camposDoFunil(settings ?? null), [settings]);
  const ativos = contarFiltrosAtivos(filters);
  const limpar = () => {
    setSearchInput("");
    onChange({ status: "all" });
  };

  return (
    // Sem moldura própria: os controles moram na linha única do cabeçalho do
    // funil (_client.tsx), que decide quando perdem o rótulo.
    <div className="contents md:flex md:min-w-0 md:items-center md:gap-2">
      <div className="relative min-w-0 basis-full md:basis-auto">
        <MagnifyingGlass
          size={16}
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-text-muted"
        />
        <Input
          type="search"
          placeholder={t("Buscar por título…")}
          aria-label={t("Buscar por título…")}
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          className="h-10 w-full pl-9 md:w-36 xl:w-48 2xl:w-64"
        />
      </div>

      {/*
        TODOS OS FILTROS NUM BOTÃO SÓ. A barra crescia um gatilho por filtro e,
        com os de data e de campo, não caberia nem no desktop. O número no botão
        diz quantos estão ligados — sem ele, filtro escondido seria filtro
        esquecido, e o quadro "sumiria" com cards sem explicação.
      */}
      <Popover>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            data-testid="botao-filtros"
            aria-label={t("Filtros")}
            title={t("Filtros")}
            className={cn("lg:h-10", ativos > 0 && "border-accent text-accent-text")}
          >
            <FadersHorizontal size={16} aria-hidden />
            <span className="hidden xl:inline">{t("Filtros")}</span>
            {ativos > 0 && (
              <span
                className="ml-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-[12px] font-semibold text-accent-foreground"
                data-testid="filtros-ativos"
              >
                {ativos}
              </span>
            )}
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="max-h-[min(75dvh,640px)] w-[min(92vw,380px)] space-y-4 overflow-y-auto"
        >
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold">{t("Filtros")}</p>
            {ativos > 0 && (
              <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={limpar}>
                {t("Limpar filtros")}
              </Button>
            )}
          </div>

          {/* Na largura do painel: cada gatilho ocupa a linha inteira. */}
          <div className="flex flex-col gap-2 [&>button]:w-full [&>button]:justify-between">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm">
                  {t("Responsável")}: {ownerLabel}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuLabel>{t("Responsável")}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => onChange({ ...filters, owner: "any" })}>
                  {t("Todos")}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => onChange({ ...filters, owner: "unassigned" })}>
                  {t("Sem responsável")}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => onChange({ ...filters, owner: user.id })}>
                  {t("Eu")}
                </DropdownMenuItem>
                {/*
            Humanos e agentes numa lista SÓ, ordenados juntos por nome. Não existe
            separador entre eles: separador agrupa, e agrupar comunica "as pessoas,
            e depois também os bots" — segregação por posição, que é a mesma ideia
            do badge "AI" colorido que o contrato de UI proíbe. Quem distingue é o
            avatar (disco preenchido = humano, círculo vazado com anel = agente),
            reusando o OwnerBadge do card para os dois não divergirem.
            O separador ACIMA (linha do "Eu") fica: ele divide as opções meta
            (Todos / Sem responsável / Eu) das pessoas, e ali agrupar está certo.
          */}
                {assignees.length > 0 && (
                  <>
                    <DropdownMenuSeparator />
                    {assignees.map((a) => (
                      <DropdownMenuItem
                        key={a.key}
                        onClick={() => onChange({ ...filters, owner: a.owner })}
                      >
                        <OwnerBadge
                          ownerKind={a.kind}
                          ownerName={a.name}
                          agentVersion={a.version}
                          foto={a.foto}
                        />
                      </DropdownMenuItem>
                    ))}
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm">
                  {t("Status")}: {statusLabel}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                {STATUS_OPTIONS.map((o) => (
                  <DropdownMenuItem
                    key={o.value}
                    onClick={() => escolherStatus(o.value)}
                  >
                    {t(o.label)}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={motivosPerdidos.length === 0 && !filters.lostReason}
                  data-testid="filtro-motivo-da-perda"
                >
                  <span className="truncate">
                    {t("Motivo da perda")}: {motivoLabel}
                  </span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuItem
                  onClick={() => onChange({ ...filters, lostReason: undefined })}
                >
                  {t("Todos")}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                {motivosPerdidos.map((motivo) => (
                  <DropdownMenuItem
                    key={motivo}
                    onClick={() => escolherMotivo(motivo)}
                  >
                    {rotuloDoMotivo(motivo)}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            {mostraCategoria ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm">
                    {t("Categoria")}: {categoriaLabel}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  <DropdownMenuItem
                    onClick={() => onChange({ ...filters, lostCategory: undefined })}
                  >
                    {t("Todas")}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  {categoriasPerdidas.map((categoria) => (
                    <DropdownMenuItem
                      key={categoria}
                      onClick={() => onChange({ ...filters, lostCategory: categoria })}
                    >
                      {categoria}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" disabled={tagOptions.length === 0}>
                  {marcadoresEscolhidos[0] ? (
                    <PontoDaEtiqueta tag={marcadoresEscolhidos[0]} className="mr-2" />
                  ) : null}
                  {tagLabel}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuItem
                  onClick={() => onChange({ ...filters, tag: undefined, tagMode: undefined })}
                >
                  {t("Todas")}
                </DropdownMenuItem>
                {/* O E/OU só aparece com DUAS etiquetas. Com uma só o parâmetro não
              muda o resultado — e um controle que não muda nada é pior do que
              nenhum. */}
                {marcadoresEscolhidos.length > 1 && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuRadioGroup
                      value={filters.tagMode === "ou" ? "ou" : "e"}
                      onValueChange={(modo) =>
                        onChange({ ...filters, tagMode: modo === "ou" ? "ou" : undefined })
                      }
                    >
                      <DropdownMenuRadioItem value="e">{t("Todas (E)")}</DropdownMenuRadioItem>
                      <DropdownMenuRadioItem value="ou">
                        {t("Qualquer uma (OU)")}
                      </DropdownMenuRadioItem>
                    </DropdownMenuRadioGroup>
                  </>
                )}
                <DropdownMenuSeparator />
                {/* Checkbox, e não item comum: `DropdownMenuCheckboxItem` marca e NÃO
              fecha o menu, que é o que permite escolher a segunda etiqueta sem
              reabrir o menu. O `onSelect` com `preventDefault` trava esse
              comportamento, porque o item de checkbox fecha por padrão. */}
                {tagOptions.map((tag) => (
                  <DropdownMenuCheckboxItem
                    key={tag}
                    checked={marcadoresEscolhidos.includes(tag)}
                    onCheckedChange={() => alternaEtiqueta(tag)}
                    onSelect={(e) => e.preventDefault()}
                  >
                    <PontoDaEtiqueta tag={tag} className="mr-2" />
                    {tag}
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={produtoOptions.length === 0 && !filters.produto}
                  data-testid="filtro-produto"
                >
                  {t("Produto")}: {produtoLabel}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuItem onClick={() => onChange({ ...filters, produto: undefined })}>
                  {t("Todos")}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                {produtoOptions.map((p) => (
                  <DropdownMenuItem
                    key={p.id}
                    onClick={() => onChange({ ...filters, produto: p.id })}
                    className={cn(p.categoria && "flex-col items-start gap-0.5 py-2")}
                  >
                    <span>{p.nome}</span>
                    {p.categoria && <span className="text-xs text-muted-foreground">{p.categoria}</span>}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            <label
              className={cn(
                "flex cursor-pointer items-center gap-2 rounded-md border border-border px-3 py-1.5 text-sm select-none",
                filters.overdueOnly && "border-accent bg-accent-soft",
              )}
            >
              <input
                type="checkbox"
                checked={!!filters.overdueOnly}
                onChange={(e) => onChange({ ...filters, overdueOnly: e.target.checked })}
              />
              {t("Apenas atrasados")}
            </label>
          </div>

          <SecaoDeFiltro titulo={t("Data de criação")}>
            <IntervaloDeDatas
              rotulo={t("Data de criação")}
              de={filters.criadoDe}
              ate={filters.criadoAte}
              onChange={(de, ate) => onChange({ ...filters, criadoDe: de, criadoAte: ate })}
              testId="filtro-criacao"
            />
          </SecaoDeFiltro>
          <SecaoDeFiltro titulo={t("Data prevista de fechamento")}>
            <IntervaloDeDatas
              rotulo={t("Data prevista de fechamento")}
              de={filters.previsaoDe}
              ate={filters.previsaoAte}
              onChange={(de, ate) => onChange({ ...filters, previsaoDe: de, previsaoAte: ate })}
              testId="filtro-previsao"
            />
          </SecaoDeFiltro>
          <SecaoDeFiltro titulo={t("Data de fechamento")}>
            <IntervaloDeDatas
              rotulo={t("Data de fechamento")}
              de={filters.fechadoDe}
              ate={filters.fechadoAte}
              onChange={(de, ate) => onChange({ ...filters, fechadoDe: de, fechadoAte: ate })}
              testId="filtro-fechamento"
            />
          </SecaoDeFiltro>
          <SecaoDeFiltro titulo={t("Campos personalizados")}>
            <FiltroDeCamposPersonalizados
              campos={camposDoQuadro}
              filters={filters}
              onChange={onChange}
            />
          </SecaoDeFiltro>
        </PopoverContent>
      </Popover>

      {onOrdenacao && <MenuDeOrdenacao ordem={ordenacao} onChange={onOrdenacao} />}

      {(filters.search || ativos > 0) && (
        <Button variant="ghost" size="sm" className="lg:h-10" onClick={limpar}>
          {t("Limpar filtros")}
        </Button>
      )}
    </div>
  );
}
