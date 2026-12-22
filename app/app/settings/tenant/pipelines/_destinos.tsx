"use client";
import { useMemo } from "react";

import { Combobox, type OpcaoDoCombobox } from "@/components/ui/combobox";
import { useConfigDoFunil } from "@/hooks/pipelines/useConfigDoFunil";
import { useT } from "@/hooks/i18n/useT";
import { ativas, type Contexto, type DestinoDeEtapa, type FunilLido } from "./_estado";

/**
 * Funil + etapa de destino — os dois Combobox oficiais, dependentes, usados na movimentação do agente
 * e na transferência de leads ao arquivar/excluir etapa.
 *
 * ⚠️ REGRAS QUE ESTE ARQUIVO GUARDA (v8):
 *  - trocar o funil LIMPA a etapa (mesmo se id/nome coincidirem — o pai zera `destStageKey`);
 *  - resposta atrasada de outro funil não vale: a leitura é por funil (react-query, chave própria) e
 *    só é usada quando `funilId` ainda é o escolhido;
 *  - só etapas ATIVAS, na ordem cadastrada, com cor; carregando, falha com nova tentativa e vazio têm tela;
 *  - o funil ATUAL usa o RASCUNHO (etapa nova, renomeada, arquivada), e nunca a leitura do servidor.
 */

export interface EtapasDoDestino {
  carregando: boolean;
  erro: boolean;
  tentarDeNovo: () => void;
  etapas: DestinoDeEtapa[];
  funil: Pick<FunilLido, "won_reason_required" | "lost_reason_required" | "name"> | null;
}

export function useEtapasDoDestino(ctx: Contexto, funilId: string, excluirKey?: string): EtapasDoDestino {
  const doAtual = funilId === ctx.funilId;
  const leitura = useConfigDoFunil(doAtual || !funilId ? null : funilId);
  return useMemo(() => {
    if (doAtual) {
      return {
        carregando: false,
        erro: false,
        tentarDeNovo: () => {},
        etapas: ativas(ctx.r)
          .filter((e) => e.key !== excluirKey)
          .map((e) => ({ key: e.key, name: e.name || "—", color: e.color, is_won: e.is_won, is_lost: e.is_lost })),
        funil: {
          name: ctx.config.pipeline.name,
          won_reason_required: ctx.r.won_reason_required,
          lost_reason_required: ctx.r.lost_reason_required,
        },
      };
    }
    return {
      carregando: !!funilId && leitura.isPending,
      erro: leitura.isError,
      tentarDeNovo: () => void leitura.refetch(),
      etapas: (leitura.data?.stages ?? [])
        .filter((e) => !e.is_archived)
        .map((e) => ({ key: e.id, name: e.name, color: e.color, is_won: e.is_won, is_lost: e.is_lost })),
      funil: leitura.data?.pipeline ?? null,
    };
  }, [doAtual, funilId, leitura.isPending, leitura.isError, leitura.data, leitura.refetch, ctx.r, ctx.config.pipeline.name, excluirKey]);
}

export function SeletorDeDestino({
  ctx,
  funilId,
  etapaKey,
  aoMudarFunil,
  aoMudarEtapa,
  excluirKey,
  idFunil,
  idEtapa,
  rotuloFunil,
  rotuloEtapa,
  desabilitado,
  invalido,
  estiloDeLinha,
}: {
  ctx: Contexto;
  funilId: string;
  etapaKey: string;
  aoMudarFunil: (id: string) => void;
  aoMudarEtapa: (key: string) => void;
  excluirKey?: string;
  idFunil?: string;
  idEtapa?: string;
  rotuloFunil: string;
  rotuloEtapa: string;
  desabilitado?: boolean;
  invalido?: boolean;
  /** Na grade da movimentação os rótulos são visíveis só no celular. */
  estiloDeLinha?: boolean;
}) {
  const t = useT();
  const destino = useEtapasDoDestino(ctx, funilId, excluirKey);
  const opcoesDeFunil: OpcaoDoCombobox[] = ctx.funis
    .filter((f) => !f.is_archived)
    .map((f) => ({
      value: f.id,
      label: f.name,
      descricao: f.id === ctx.funilId ? t("Funil atual") : undefined,
    }));
  const opcoesDeEtapa: OpcaoDoCombobox[] = destino.etapas.map((e) => ({
    value: e.key,
    label: e.name,
    cor: e.color,
  }));
  return (
    <>
      <label className="flex min-w-0 flex-col gap-1.5" htmlFor={idFunil}>
        <span className={estiloDeLinha ? "text-xs font-medium text-text-muted lg:sr-only" : "text-sm font-semibold"}>{rotuloFunil}</span>
        <Combobox
          id={idFunil}
          value={funilId}
          onValueChange={aoMudarFunil}
          options={opcoesDeFunil}
          placeholder={t("Selecionar funil")}
          searchPlaceholder={t("Buscar funil")}
          emptyText={t("Nenhum funil encontrado.")}
          disabled={desabilitado}
          aria-label={rotuloFunil}
          aria-invalid={invalido && !funilId ? true : undefined}
        />
      </label>
      <div className="flex min-w-0 flex-col gap-1.5">
        <label className={estiloDeLinha ? "text-xs font-medium text-text-muted lg:sr-only" : "text-sm font-semibold"} htmlFor={idEtapa}>
          {rotuloEtapa}
        </label>
        {destino.erro ? (
          <div className="flex items-center gap-2 text-xs text-warning-fg" role="alert">
            {t("Não foi possível carregar as etapas.")}
            <button type="button" className="underline underline-offset-2" onClick={destino.tentarDeNovo}>
              {t("Tentar de novo")}
            </button>
          </div>
        ) : (
          <Combobox
            id={idEtapa}
            value={etapaKey}
            onValueChange={aoMudarEtapa}
            options={opcoesDeEtapa}
            placeholder={destino.carregando ? t("Carregando etapas…") : t("Selecionar etapa")}
            searchPlaceholder={t("Buscar etapa")}
            emptyText={destino.carregando ? t("Carregando…") : t("Este funil não tem etapas ativas.")}
            disabled={desabilitado || destino.carregando || !funilId}
            aria-label={rotuloEtapa}
            aria-invalid={invalido && !etapaKey ? true : undefined}
          />
        )}
      </div>
    </>
  );
}
