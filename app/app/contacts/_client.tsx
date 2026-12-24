"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useT } from "@/hooks/i18n/useT";
import { CaretDown, DownloadSimple, Plus, MagnifyingGlass, UploadSimple, UsersThree } from "@/lib/ui/icons";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useContactList } from "@/hooks/contacts/useContactList";
import { ContactsTable } from "@/components/contacts/ContactsTable";
import { FiltrosDeContatosPainel } from "@/components/contacts/FiltrosDeContatos";
import { useCamposPersonalizados } from "@/hooks/campos/useCamposPersonalizados";
import { useContactTagVocabulary } from "@/hooks/contacts/useContactTagVocabulary";
import { SEM_FILTROS, inteiroOuNada, paramDeCampos, quantosFiltros, type FiltrosDeContatos } from "@/lib/contacts/filtros";
import { NewContactDialog } from "@/components/contacts/NewContactDialog";
import { ImportContactsDialog } from "@/components/contacts/ImportContactsDialog";
import { TAG_DE_CLIENTE } from "@/lib/contacts/cliente";
import { useActiveOrg } from "@/hooks/auth/AuthProvider";
import { MergeDialog } from "@/components/contacts/MergeDialog";
import { AcoesEmMassa, exportarContatos } from "@/components/contacts/AcoesEmMassa";
import type { FiltroDaLista } from "@/lib/contacts/em-massa";
import { EmptyContacts } from "@/components/empty";
import type { ContactOrderBy } from "@/lib/schemas/contacts";

const PAGE_SIZE_OPTIONS = [25, 50, 100] as const;

const SEM_SELECAO: ReadonlySet<string> = new Set();

export function ContactsListClient() {
  const t = useT();
  const clientesLigado = useActiveOrg()?.cliente_pela_agenda === true;
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  // Todos os filtros do painel "Filtros" num objeto só: etiquetas (com E/OU, #1274), origens,
  // dias desde o último ganho, campos personalizados e "só pessoais" (spec 21, etapa 15).
  const [filtrosDoPainel, setFiltrosDoPainel] = useState<FiltrosDeContatos>(SEM_FILTROS);
  const { tags, tagMode, origens, soPessoais } = filtrosDoPainel;
  const [orderBy, setOrderBy] = useState<ContactOrderBy>("last_activity_at");
  const [orderDir, setOrderDir] = useState<"asc" | "desc">("desc");
  const [limit, setLimit] = useState<number>(25);
  const [createOpen, setCreateOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [duplicadosOpen, setDuplicadosOpen] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchInput), 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const definicoesDeCampo = useCamposPersonalizados("contact");
  const camposParam = useMemo(
    () => paramDeCampos(filtrosDoPainel.campos, definicoesDeCampo.data?.definicoes ?? []),
    [filtrosDoPainel.campos, definicoesDeCampo.data],
  );
  const ganhoDiasMin = inteiroOuNada(filtrosDoPainel.ganhoDe);
  const ganhoDiasMax = inteiroOuNada(filtrosDoPainel.ganhoAte);

  const filters = useMemo(
    () => ({
      search,
      tag: tags.length > 0 ? tags : undefined,
      tagMode,
      source: origens.length > 0 ? origens : undefined,
      ganhoDiasMin,
      ganhoDiasMax,
      campo: camposParam.length > 0 ? camposParam : undefined,
      pessoais: soPessoais || undefined,
      order_by: orderBy,
      order_dir: orderDir,
      limit,
    }),
    [search, tags, tagMode, origens, ganhoDiasMin, ganhoDiasMax, camposParam, soPessoais, orderBy, orderDir, limit],
  );
  const q = useContactList(filters);

  // O filtro atual no formato das ações em massa e da exportação.
  const filtroDaLista = useMemo<FiltroDaLista>(
    () => ({
      ...(search ? { search } : {}),
      ...(tags.length > 0 ? { tag: tags } : {}),
      ...(tagMode === "ou" ? { modo: "ou" as const } : {}),
      ...(origens.length > 0 ? { source: origens } : {}),
      ...(ganhoDiasMin !== undefined ? { ganho_dias_min: ganhoDiasMin } : {}),
      ...(ganhoDiasMax !== undefined ? { ganho_dias_max: ganhoDiasMax } : {}),
      ...(camposParam.length > 0 ? { campo: camposParam } : {}),
      ...(soPessoais ? { pessoais: true } : {}),
    }),
    [search, tags, tagMode, origens, ganhoDiasMin, ganhoDiasMax, camposParam, soPessoais],
  );
  // A seleção vale para o filtro em que foi feita: trocar o filtro troca o
  // universo, e a seleção antiga deixa de valer sem precisar de efeito.
  const chaveDoFiltro = JSON.stringify(filtroDaLista);
  const [selecao, setSelecao] = useState<{ chave: string; marcados: ReadonlySet<string>; todos: boolean }>({
    chave: "",
    marcados: new Set(),
    todos: false,
  });
  const vale = selecao.chave === chaveDoFiltro;
  const marcados = vale ? selecao.marcados : SEM_SELECAO;
  const todosDoFiltro = vale && selecao.todos;
  const selecionar = (marcadosNovos: ReadonlySet<string>, todos = false) =>
    setSelecao({ chave: chaveDoFiltro, marcados: marcadosNovos, todos });
  const [exportando, setExportando] = useState(false);

  const allContacts = useMemo(
    () => q.data?.pages.flatMap((p) => p.data) ?? [],
    [q.data],
  );

  const orgId = useActiveOrg()?.orgId ?? null;
  const vocabulario = useContactTagVocabulary(orgId);
  const tagOptions = useMemo(() => {
    const set = new Set<string>();
    // As tags EM USO na organização inteira (não só as da página carregada) + as da página.
    for (const tag of vocabulario.data ?? []) set.add(tag);
    for (const c of allContacts) for (const tag of c.tags) set.add(tag);
    // `cliente` na lista mesmo que nenhum contato da página carregada a tenha —
    // COM A REGRA LIGADA. As demais opções saem do que já foi paginado — o que
    // basta para etiqueta que a equipe criou e usa em bloco, e falha justamente
    // para esta, que o sistema escreve sozinho e cujo primeiro uso é "filtrar
    // quem já é cliente" numa base grande, onde a primeira página pode não ter
    // nenhum. Desligada, a opção fixa ofereceria um filtro de uma regra que não
    // roda; quem já tem a etiqueta continua aparecendo pela linha de cima.
    if (clientesLigado) set.add(TAG_DE_CLIENTE);
    return Array.from(set).sort();
  }, [allContacts, clientesLigado, vocabulario.data]);

  const handleSort = useCallback(
    (column: ContactOrderBy) => {
      if (column === orderBy) {
        setOrderDir((d) => (d === "asc" ? "desc" : "asc"));
      } else {
        setOrderBy(column);
        setOrderDir(column === "display_name" ? "asc" : "desc");
      }
    },
    [orderBy],
  );

  return (
    <div className="space-y-4 p-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <div className="min-w-0">
          <h1 className="es-page-title">{t("Contatos")}</h1>
          <p className="text-sm text-muted-foreground">
            {t("Busque, filtre e gerencie seus contatos.")}
          </p>
        </div>
        {/*
          A estrutura é a da main (o "Importar CSV" do PR #313); o `shrink-0`
          vem do PR #267, e vale para os DOIS botões agora: numa tela de 390px
          uma linha de dois botões sem isso comprime os rótulos.
        */}
        <div className="flex shrink-0 items-center gap-2">
          {/*
            A porta do recurso de duplicados fica AQUI, na tela que já existe, e
            não num item de menu novo: quem descobre que tem contato repetido
            descobre olhando a lista, e a barra lateral não precisa crescer para
            um trabalho que se faz de vez em quando.
          */}
          <Button variant="outline" onClick={() => setDuplicadosOpen(true)}>
            <UsersThree size={16} weight="bold" aria-hidden />
            <span>{t("Duplicados")}</span>
          </Button>
          <Button variant="outline" onClick={() => setImportOpen(true)}>
            <UploadSimple size={16} weight="bold" aria-hidden />
            <span>{t("Importar CSV")}</span>
          </Button>
          <Button
            variant="outline"
            disabled={exportando}
            title={t("Exporta os contatos do filtro atual em CSV")}
            data-testid="contatos-exportar"
            onClick={async () => {
              setExportando(true);
              await exportarContatos({ filtro: filtroDaLista }, t).finally(() => setExportando(false));
            }}
          >
            <DownloadSimple size={16} weight="bold" aria-hidden />
            <span>{exportando ? t("Exportando…") : t("Exportar")}</span>
          </Button>
          <Button onClick={() => setCreateOpen(true)}>
            <Plus size={16} weight="bold" aria-hidden />
            <span>{t("Novo contato")}</span>
          </Button>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-surface p-2">
        <div className="relative w-full sm:w-72">
          <MagnifyingGlass
            size={16}
            className="absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            placeholder={t("Buscar por nome, email ou telefone…")}
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="h-9 w-full pl-8"
          />
        </div>

        <FiltrosDeContatosPainel
          valor={filtrosDoPainel}
          onChange={setFiltrosDoPainel}
          tagsDisponiveis={tagOptions}
        />

        {/* Select de verdade: rótulo "Por página", valor atual e seta, para não parecer só um dado. */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" aria-label={`${t("Itens por página")}: ${limit}`}>
              <span className="text-muted-foreground">{t("Por página")}:</span>
              <span>{limit}</span>
              <CaretDown size={14} weight="bold" aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuLabel>{t("Itens por página")}</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {PAGE_SIZE_OPTIONS.map((n) => (
              <DropdownMenuItem key={n} onClick={() => setLimit(n)}>
                {n}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        {(search || quantosFiltros(filtrosDoPainel) > 0) && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setSearchInput("");
              setSearch("");
              setFiltrosDoPainel(SEM_FILTROS);
            }}
          >
            {t("Limpar filtros")}
          </Button>
        )}
      </div>

      {q.isLoading ? (
        <div className="space-y-2">
          {[1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : q.isError ? (
        <Card className="p-6 text-center">
          <p className="text-sm text-error-fg">{t("Erro ao carregar contatos.")}</p>
          <Button
            size="sm"
            variant="outline"
            className="mt-2"
            onClick={() => q.refetch()}
          >
            {t("Tentar novamente")}
          </Button>
        </Card>
      ) : allContacts.length === 0 ? (
        <Card className="p-2">
          <EmptyContacts />
        </Card>
      ) : (
        <>
          <AcoesEmMassa
            marcados={marcados}
            todosDoFiltro={todosDoFiltro}
            filtro={filtroDaLista}
            paginaInteiraMarcada={allContacts.length > 0 && allContacts.every((c) => marcados.has(c.id))}
            haMais={Boolean(q.hasNextPage)}
            onSelecionarTodosDoFiltro={() => selecionar(marcados, true)}
            onLimpar={() => selecionar(new Set())}
          />
          <Card className="overflow-hidden">
            <ContactsTable
              contacts={allContacts}
              orderBy={orderBy}
              orderDir={orderDir}
              onSort={handleSort}
              selecao={{
                marcados,
                alternar: (id) => {
                  const n = new Set(marcados);
                  if (n.has(id)) n.delete(id);
                  else n.add(id);
                  selecionar(n);
                },
                alternarTodos: (marcar) =>
                  selecionar(marcar ? new Set(allContacts.map((c) => c.id)) : new Set()),
              }}
            />
          </Card>
          <div className="flex flex-col items-center gap-2 sm:flex-row sm:justify-between">
            <p className="text-sm text-muted-foreground">
              {allContacts.length} {allContacts.length === 1 ? t("contato") : t("contatos")}
              {q.hasNextPage ? ` ${t("carregados — há mais resultados")}` : ""}
            </p>
            {q.hasNextPage && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => q.fetchNextPage()}
                disabled={q.isFetchingNextPage} carregando={q.isFetchingNextPage}
              >
                {q.isFetchingNextPage ? t("Carregando…") : t("Carregar mais")}
              </Button>
            )}
          </div>
        </>
      )}

      <NewContactDialog open={createOpen} onOpenChange={setCreateOpen} />
      <ImportContactsDialog open={importOpen} onOpenChange={setImportOpen} />
      <MergeDialog open={duplicadosOpen} onOpenChange={setDuplicadosOpen} />
    </div>
  );
}
