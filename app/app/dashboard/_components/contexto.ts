"use client";

import { createContext, type ReactNode, useContext, useMemo } from "react";

import { useTagDeIdioma } from "@/hooks/i18n/useLocaleDeData";
import { useT } from "@/hooks/i18n/useT";
import { type Aba, duracao, periodoAnterior, temHistorico } from "@/lib/metrics/dashboard";

/** Cada aba usa os seus; trocar de aba zera todos. */
export interface Filtros {
  funil?: string;
  /** `sem` = sem responsável. */
  responsavel?: string;
  /** Vazio é a origem não informada. */
  origem?: string;
  moeda?: string;
  agente?: string;
  canal?: string;
}

export interface ValorDoDashboard {
  fuso: string;
  hoje: string;
  de: string;
  ate: string;
  filtros: Filtros;
  mudarFiltros: (f: Filtros) => void;
  limpar: () => void;
  comparar: boolean;
  mudarComparar: (v: boolean) => void;
  abrir: (janela: ReactNode) => void;
  avisar: (texto: string) => void;
}

export const NOME_DA_ABA: Record<Aba, string> = {
  geral: "Visão geral",
  ia: "Inteligência artificial",
  atendimento: "Atendimento",
};

export const ContextoDoDashboard = createContext<ValorDoDashboard | null>(null);

export function useDashboard(): ValorDoDashboard {
  const valor = useContext(ContextoDoDashboard);
  if (!valor) throw new Error("useDashboard fora do Dashboard");
  return valor;
}

export type Parametros = Record<string, string | undefined>;

/** Período + filtros, do jeito que as rotas `/api/v1/dashboard/*` leem. */
export function useParametros(): Parametros {
  const { de, ate, filtros } = useDashboard();
  return { de, ate, ...filtros };
}

/** A comparação com o período anterior, quando ligada e com histórico inteiro. */
export function useComparacao(desde: string | null) {
  const { de, ate, fuso, comparar } = useDashboard();
  const disponivel = temHistorico(de, ate, desde, fuso);
  return { disponivel, ligada: comparar && disponivel, anterior: periodoAnterior(de, ate) };
}

const ORIGENS: Record<string, string> = {
  "": "Não informada",
  whatsapp: "WhatsApp",
  instagram: "Instagram",
  facebook: "Facebook",
  site: "Site",
  manual: "Cadastro manual",
  import: "Importação",
  automation: "Automação",
  agent: "Agente de IA",
  webhook: "Webhook",
};

/** Os números do jeito da tela, no idioma da pessoa e no fuso da organização. */
export function useFormato() {
  const t = useT();
  const tag = useTagDeIdioma();
  const { fuso } = useDashboard();
  return useMemo(() => {
    const semBase = t("Sem base");
    const numero = (v: number, casas = 0) =>
      v.toLocaleString(tag, { minimumFractionDigits: casas, maximumFractionDigits: casas });
    const data = (opcoes: Intl.DateTimeFormatOptions, timeZone = fuso) =>
      new Intl.DateTimeFormat(tag, { ...opcoes, timeZone });
    const curta = data({ day: "2-digit", month: "2-digit" }, "UTC");
    const completa = data({
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
    const relogio = data({ hour: "2-digit", minute: "2-digit" });
    const comAno = data({ day: "2-digit", month: "2-digit", year: "numeric" });
    const dia = (d: string) => curta.format(new Date(`${d}T12:00:00Z`));
    const nomeDoFuso = data({ timeZoneName: "longGeneric" })
      .formatToParts(new Date())
      .find((p) => p.type === "timeZoneName");
    return {
      semBase,
      numero,
      // "Horário Padrão de Brasília" → como se fala.
      fuso: nomeDoFuso?.value.replace(" Padrão", "") ?? fuso,
      simbolo: (moeda: string) =>
        new Intl.NumberFormat(tag, { style: "currency", currency: moeda })
          .formatToParts(0)
          .find((p) => p.type === "currency")?.value ?? moeda,
      /** O eixo do gráfico: 1,5 mi · 25 mil · 800. */
      curto: (v: number) => {
        if (v >= 1_000_000) return `${numero(v / 1_000_000, 1)} ${t("mi")}`;
        return v >= 1000 ? `${numero(v / 1000, v % 1000 ? 1 : 0)} ${t("mil")}` : numero(v);
      },
      dinheiro: (centavos: number | null, moeda: string) =>
        centavos === null
          ? semBase
          : (centavos / 100).toLocaleString(tag, { style: "currency", currency: moeda }),
      percentual: (v: number | null) => (v === null ? semBase : `${numero(v, 1)}%`),
      tempo: (minutos: number | null) => duracao(minutos) ?? semBase,
      dia,
      intervalo: (de: string, ate: string) => `${dia(de)} – ${dia(ate)} ${ate.slice(0, 4)}`,
      quando: (iso: string) => completa.format(new Date(iso)),
      hora: (iso: string) => relogio.format(new Date(iso)),
      dataDe: (iso: string) => comAno.format(new Date(iso)),
      origem: (o: string) => {
        const chave = o.toLowerCase();
        return Object.hasOwn(ORIGENS, chave) ? t(ORIGENS[chave]!) : o;
      },
    };
  }, [t, tag, fuso]);
}
