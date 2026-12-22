"use client";
import { useMemo, useState } from "react";

import { ChipDeEtiqueta } from "@/components/tags/ChipDeEtiqueta";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAssignableMembers } from "@/hooks/inbox/useAssignableMembers";
import { useTagDeIdioma } from "@/hooks/i18n/useLocaleDeData";
import { useT } from "@/hooks/i18n/useT";
import { camposDoFunil } from "@/lib/leads/campos-do-funil";
import { resolveLeadOwner } from "@/lib/kanban/owner";
import type { Pipeline, Stage } from "@/lib/kanban/types";
import { formatValorDoNegocio, MOEDA_PADRAO } from "@/lib/money";
import type { Lead } from "@/lib/types/leads";
import { CaretDown, CaretUp } from "@/lib/ui/icons";

import { LeadDossier } from "./LeadDossier";

type Coluna = "title" | "stage" | "value" | "created_at";

/** Linhas por vez: o quadro já tem todos os leads na memória, mas desenhar milhares de linhas de uma vez trava a tela. */
const POR_VEZ = 100;

interface Props {
  pipelineId: string;
  pipeline: Pipeline;
  stages: Stage[];
  /** Os leads já filtrados pela barra da página — a MESMA entrada do quadro. */
  leads: Lead[];
  selectedIds: string[];
  onSelectionChange: (ids: string[]) => void;
}

/**
 * A visão Lista do funil: os mesmos leads do quadro, no formato da lista de Contatos
 * (colunas de largura fixa, texto longo com reticências). Os filtros são os da barra
 * da página, que valem para as duas visões; a seleção alimenta a mesma barra de ações
 * em lote do quadro, e clicar no nome abre a mesma ficha (`LeadDossier`).
 */
export function ListaDoFunil({ pipelineId, pipeline, stages, leads, selectedIds, onSelectionChange }: Props) {
  const t = useT();
  const tagDoIdioma = useTagDeIdioma();
  const { data: members } = useAssignableMembers(true);
  const ownerNames = useMemo(
    () => new Map((members ?? []).map((m) => [m.user_id, m.full_name])),
    [members],
  );
  const etapas = useMemo(() => new Map(stages.map((s) => [s.id, s])), [stages]);
  const [ordem, setOrdem] = useState<{ coluna: Coluna; dir: "asc" | "desc" }>({
    coluna: "created_at",
    dir: "desc",
  });
  const [visiveis, setVisiveis] = useState(POR_VEZ);
  const [dossieId, setDossieId] = useState<string | null>(null);

  const ordenados = useMemo(() => {
    const sinal = ordem.dir === "asc" ? 1 : -1;
    const chave = (l: Lead): string | number => {
      switch (ordem.coluna) {
        case "title":
          return l.title.toLocaleLowerCase();
        case "stage":
          return etapas.get(l.stage_id)?.position ?? 0;
        case "value":
          return l.value_cents ?? -1;
        default:
          return l.created_at;
      }
    };
    return [...leads].sort((a, b) => {
      const x = chave(a);
      const y = chave(b);
      return x < y ? -sinal : x > y ? sinal : a.id < b.id ? -1 : 1;
    });
  }, [leads, ordem, etapas]);

  const selecionados = new Set(selectedIds);
  const pagina = ordenados.slice(0, visiveis);
  const leadDoDossie = dossieId ? (leads.find((l) => l.id === dossieId) ?? null) : null;

  function ordenar(coluna: Coluna) {
    setOrdem((o) =>
      o.coluna === coluna
        ? { coluna, dir: o.dir === "asc" ? "desc" : "asc" }
        : { coluna, dir: coluna === "title" || coluna === "stage" ? "asc" : "desc" },
    );
  }

  const cabecalho = (coluna: Coluna, rotulo: string) => {
    const ativa = ordem.coluna === coluna;
    return (
      <TableHead key={coluna}>
        <button
          type="button"
          onClick={() => ordenar(coluna)}
          aria-sort={ativa ? (ordem.dir === "asc" ? "ascending" : "descending") : "none"}
          className="inline-flex max-w-full items-center gap-1 whitespace-nowrap font-medium hover:text-foreground"
        >
          {rotulo}
          <span className="inline-flex flex-col -space-y-1" aria-hidden>
            <CaretUp size={12} weight="bold" className={ativa && ordem.dir === "asc" ? "text-foreground" : "text-muted-foreground"} />
            <CaretDown size={12} weight="bold" className={ativa && ordem.dir === "desc" ? "text-foreground" : "text-muted-foreground"} />
          </span>
        </button>
      </TableHead>
    );
  };

  if (leads.length === 0) {
    return (
      <Card className="p-6 text-center text-sm text-muted-foreground">
        {t("Nenhum lead com estes filtros.")}
      </Card>
    );
  }

  const todosMarcados = pagina.length > 0 && pagina.every((l) => selecionados.has(l.id));

  return (
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto" data-testid="lista-do-funil">
      <Card className="overflow-clip">
        <Table className="table-fixed min-w-[1040px]">
          <colgroup>
            <col className="w-12" />
            <col />
            <col />
            <col className="w-44" />
            <col className="w-40" />
            <col className="w-36" />
            <col className="w-44" />
            <col className="w-36" />
          </colgroup>
          <TableHeader className="[&_th]:sticky [&_th]:top-0 [&_th]:z-10 [&_th]:bg-surface">
            <TableRow>
              <TableHead className="w-12">
                <input
                  type="checkbox"
                  className="size-4 cursor-pointer accent-primary"
                  aria-label={t("Selecionar todos desta página")}
                  checked={todosMarcados}
                  onChange={(e) => {
                    const daPagina = new Set(pagina.map((l) => l.id));
                    onSelectionChange(
                      e.target.checked
                        ? [...new Set([...selectedIds, ...daPagina])]
                        : selectedIds.filter((id) => !daPagina.has(id)),
                    );
                  }}
                />
              </TableHead>
              {cabecalho("title", t("Lead"))}
              <TableHead>{t("Contato")}</TableHead>
              {cabecalho("stage", t("Etapa"))}
              <TableHead>{t("Responsável")}</TableHead>
              {cabecalho("value", t("Valor"))}
              <TableHead>{t("Tags")}</TableHead>
              {cabecalho("created_at", t("Criado em"))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {pagina.map((l) => {
              const etapa = etapas.get(l.stage_id);
              const dono = resolveLeadOwner(l, ownerNames);
              return (
                <TableRow key={l.id} data-state={selecionados.has(l.id) ? "selected" : undefined}>
                  <TableCell className="w-12">
                    <input
                      type="checkbox"
                      className="size-4 cursor-pointer accent-primary"
                      aria-label={`${t("Selecionar")} ${l.title}`}
                      checked={selecionados.has(l.id)}
                      onChange={() =>
                        onSelectionChange(
                          selecionados.has(l.id)
                            ? selectedIds.filter((id) => id !== l.id)
                            : [...selectedIds, l.id],
                        )
                      }
                    />
                  </TableCell>
                  <TableCell className="font-medium">
                    <button
                      type="button"
                      onClick={() => setDossieId(l.id)}
                      title={l.title}
                      className="block w-full truncate text-left hover:underline"
                    >
                      {l.title}
                    </button>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    <span className="block truncate" title={l.contact_name ?? undefined}>{l.contact_name ?? "—"}</span>
                  </TableCell>
                  <TableCell>
                    <span className="flex min-w-0 items-center gap-2" title={etapa?.name}>
                      <span
                        aria-hidden
                        className="size-2.5 shrink-0 rounded-full bg-border"
                        style={etapa?.color ? { backgroundColor: etapa.color } : undefined}
                      />
                      <span className="truncate">{etapa?.name ?? "—"}</span>
                    </span>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    <span className="block truncate" title={dono.name ?? undefined}>{dono.name ?? "—"}</span>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    <span className="block truncate">
                      {l.value_cents === null ? "—" : formatValorDoNegocio(l.value_cents, l.currency ?? MOEDA_PADRAO)}
                    </span>
                  </TableCell>
                  <TableCell>
                    {l.tags.length === 0 ? (
                      <span className="text-xs text-muted-foreground">—</span>
                    ) : (
                      <div className="flex items-center gap-1 overflow-hidden" title={l.tags.join(", ")}>
                        {l.tags.slice(0, 2).map((tag) => (
                          <ChipDeEtiqueta key={tag} tag={tag} entidade="lead" className="min-w-0 max-w-[5.5rem] truncate" />
                        ))}
                        {l.tags.length > 2 && (
                          <span className="shrink-0 text-xs text-muted-foreground">+{l.tags.length - 2}</span>
                        )}
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    <span className="block truncate">{new Date(l.created_at).toLocaleDateString(tagDoIdioma)}</span>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Card>
      <div className="flex flex-col items-center gap-2 sm:flex-row sm:justify-between">
        <p className="text-sm text-muted-foreground">
          {Math.min(visiveis, ordenados.length)} / {ordenados.length}
        </p>
        {visiveis < ordenados.length && (
          <Button variant="outline" size="sm" onClick={() => setVisiveis((n) => n + POR_VEZ)}>
            {t("Carregar mais")}
          </Button>
        )}
      </div>

      {leadDoDossie && (
        <LeadDossier
          open
          onOpenChange={(aberto) => {
            if (!aberto) setDossieId(null);
          }}
          lead={leadDoDossie}
          pipelineId={pipelineId}
          fieldDefs={camposDoFunil(pipeline.settings)}
          stageName={etapas.get(leadDoDossie.stage_id)?.name ?? "—"}
          ownerNames={ownerNames}
        />
      )}
    </div>
  );
}
