"use client";

/** O que toda aba tem em volta do conteúdo: filtros, comparação, período e rodapé. */
import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { useT } from "@/hooks/i18n/useT";
import { diaLocalISO } from "@/lib/agenda/fuso";
import type { Aba } from "@/lib/metrics/dashboard";

import { useComparacao, useDashboard, useFormato } from "./contexto";
import { Criterios } from "./janelas";
import { Botao, Espera } from "./pecas";

/** A barra de filtros com o botão de limpar e a chave da comparação. */
function BarraDeFiltros({ disponivel, children }: { disponivel: boolean; children: ReactNode }) {
  const t = useT();
  const { filtros, limpar, comparar, mudarComparar } = useDashboard();
  const filtrado = Object.values(filtros).some((v) => v !== undefined);
  return (
    <div className="filterbar">
      <div className="filters">
        {children}
        {filtrado ? (
          <Botao className="text-btn compact" onClick={limpar}>
            {t("Limpar")}
          </Botao>
        ) : null}
      </div>
      <label className="compare">
        <input
          type="checkbox"
          checked={comparar && disponivel}
          disabled={!disponivel}
          onChange={(e) => mudarComparar(e.target.checked)}
        />
        <span className="switch-track" />
        {disponivel ? t("Comparar período anterior") : t("Histórico insuficiente para comparar")}
      </label>
    </div>
  );
}

/** A linha do período. `registro` = desde quando esta aba tem histórico próprio. */
function LinhaDoPeriodo({
  agora,
  anterior,
  registro,
}: {
  agora: string;
  anterior: { de: string; ate: string } | null;
  registro?: string | null;
}) {
  const t = useT();
  const f = useFormato();
  const { de, ate, hoje, fuso } = useDashboard();
  const inicio = registro ? diaLocalISO(new Date(registro), fuso) : null;
  return (
    <div className="period-line">
      <div>
        <span className="section-eyebrow">{t("Resultados do período")}</span>
        <span className="period-meta">
          {f.intervalo(de, ate)}
          {anterior ? ` · vs. ${f.intervalo(anterior.de, anterior.ate)}` : ""}
          {ate === hoje ? ` · ${t("até")} ${f.hora(agora)}` : ""}
        </span>
      </div>
      <span className="demo-tag">
        {inicio && de < inicio && registro
          ? `${t("Histórico disponível desde")} ${f.dataDe(registro)}`
          : `${t("Atualizado às")} ${f.hora(agora)}`}
      </span>
    </div>
  );
}

export function Moldura<T extends { agora: string; historico_desde: string | null }>({
  aba,
  filtros,
  painel,
  registro = false,
  children,
}: {
  aba: Aba;
  filtros: ReactNode;
  painel: UseQueryResult<T>;
  /** Esta aba depende do registro de atendimentos, que tem data de início. */
  registro?: boolean;
  children: (dados: T) => ReactNode;
}) {
  const t = useT();
  const f = useFormato();
  const { abrir } = useDashboard();
  const { data, isError, isPlaceholderData, refetch } = painel;
  const c = useComparacao(data?.historico_desde ?? null);
  return (
    <>
      <BarraDeFiltros disponivel={!data || c.disponivel}>{filtros}</BarraDeFiltros>
      <div
        id="dash3-painel"
        role="tabpanel"
        aria-labelledby={`dash3-aba-${aba}`}
        aria-busy={isPlaceholderData || undefined}
        style={isPlaceholderData ? { opacity: 0.6 } : undefined}
      >
        {data ? (
          <>
            <LinhaDoPeriodo
              agora={data.agora}
              anterior={c.ligada ? c.anterior : null}
              registro={registro ? data.historico_desde : null}
            />
            {children(data)}
          </>
        ) : (
          <Espera erro={isError} tentar={refetch} />
        )}
      </div>
      <footer className="page-footer">
        <span>{data ? `${t("Dados do CRM")} · ${f.quando(data.agora)} · ${f.fuso}` : f.fuso}</span>
        <Botao className="text-btn" icone="info" onClick={() => abrir(<Criterios aba={aba} />)}>
          {t("Como os indicadores são calculados")}
        </Botao>
      </footer>
    </>
  );
}
