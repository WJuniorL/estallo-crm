"use client";

/**
 * O dashboard em três abas. Aba e período moram na URL (`?aba=ia&periodo=7d`);
 * os filtros são de cada aba e zeram na troca, como no modelo aprovado.
 */
import { useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { useT } from "@/hooks/i18n/useT";
import { diaLocalISO } from "@/lib/agenda/fuso";
import {
  type Aba,
  ABAS,
  type AtendimentoPayload,
  type Celula,
  contarDias,
  type IaPayload,
  PERIODO_MAXIMO_DIAS,
  razao,
  somarDias,
  type VisaoGeralPayload,
} from "@/lib/metrics/dashboard";

import { Atendimento } from "./Atendimento";
import {
  ContextoDoDashboard,
  type Filtros,
  NOME_DA_ABA,
  useDashboard,
  useFormato,
  type ValorDoDashboard,
} from "./contexto";
import "./dashboard.css";
import { Icone, type NomeDoIcone } from "./icones";
import { InteligenciaArtificial } from "./InteligenciaArtificial";
import { PeriodoPersonalizado } from "./janelas";
import { baixarCsv, Botao, type Opcao, type Rota, Seletor } from "./pecas";
import { VisaoGeral } from "./VisaoGeral";

const PERIODOS = ["7d", "30d", "mes", "custom"] as const;
type Periodo = (typeof PERIODOS)[number];

const ICONE_DA_ABA: Record<Aba, NomeDoIcone> = {
  geral: "overview",
  ia: "bot",
  atendimento: "chat",
};
const ROTA_DA_ABA: Record<Aba, Rota> = {
  geral: "visao-geral",
  ia: "ia",
  atendimento: "atendimento",
};

interface Escolha {
  aba: Aba;
  periodo: Periodo;
  de: string;
  ate: string;
}

/** O que veio na URL, já conferido: link velho ou adulterado cai no padrão. */
function lerUrl(
  url: Record<string, string | undefined>,
  hoje: string,
  abas: readonly Aba[],
): Escolha {
  const aba = abas.find((a) => a === url.aba) ?? "geral";
  const dia = (d: string | undefined): d is string =>
    !!d && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));
  const { de, ate } = url;
  if (
    url.periodo === "custom" &&
    dia(de) &&
    dia(ate) &&
    de <= ate &&
    ate <= hoje &&
    contarDias(de, ate) <= PERIODO_MAXIMO_DIAS
  ) {
    return { aba, periodo: "custom", de, ate };
  }
  const periodo = PERIODOS.find((p) => p === url.periodo && p !== "custom") ?? "30d";
  return { aba, periodo, de: hoje, ate: hoje };
}

function datas(e: Escolha, hoje: string): { de: string; ate: string } {
  if (e.periodo === "custom") return { de: e.de, ate: e.ate };
  if (e.periodo === "mes") return { de: `${hoje.slice(0, 8)}01`, ate: hoje };
  return { de: somarDias(hoje, e.periodo === "7d" ? -6 : -29), ate: hoje };
}

export interface DashboardProps {
  fuso: string;
  funis: Opcao[];
  agentes: Opcao[];
  /** manager+: vê a aba de IA e filtra por responsável. */
  gestor: boolean;
  url: Record<string, string | undefined>;
}

export function Dashboard({ fuso, funis, agentes, gestor, url }: DashboardProps) {
  const hoje = diaLocalISO(new Date(), fuso);
  const abas = useMemo(() => ABAS.filter((a) => gestor || a !== "ia"), [gestor]);
  const [escolha, setEscolha] = useState(() => lerUrl(url, hoje, abas));
  const [filtros, mudarFiltros] = useState<Filtros>({});
  const [comparar, mudarComparar] = useState(true);
  const [janela, abrir] = useState<ReactNode>(null);
  const [aviso, setAviso] = useState<{ texto: string } | null>(null);
  const { aba, periodo } = escolha;
  const { de, ate } = datas(escolha, hoje);

  useEffect(() => {
    const q = new URLSearchParams({ aba, periodo, ...(periodo === "custom" ? { de, ate } : {}) });
    window.history.replaceState(null, "", `?${q}`);
  }, [aba, periodo, de, ate]);

  useEffect(() => {
    if (!aviso) return;
    const prazo = setTimeout(() => setAviso(null), 3000);
    return () => clearTimeout(prazo);
  }, [aviso]);

  const valor: ValorDoDashboard = {
    fuso,
    hoje,
    de,
    ate,
    filtros,
    mudarFiltros,
    limpar: () => mudarFiltros({}),
    comparar,
    mudarComparar,
    abrir,
    avisar: (texto) => setAviso({ texto }),
  };

  return (
    <ContextoDoDashboard.Provider value={valor}>
      {/* A margem negativa devolve o respiro do AppShell: o do modelo é o da própria página. */}
      <div className="dash3 dash3-tela -m-4 sm:-m-6">
        <div className="page">
          <Topo escolha={escolha} funis={funis} agentes={agentes} aoMudar={setEscolha} />
          <Abas
            abas={abas}
            aba={aba}
            aoMudar={(nova) => {
              setEscolha((e) => ({ ...e, aba: nova }));
              mudarFiltros({});
            }}
          />
          {aba === "geral" ? <VisaoGeral funis={funis} gestor={gestor} /> : null}
          {aba === "ia" ? <InteligenciaArtificial agentes={agentes} /> : null}
          {aba === "atendimento" ? <Atendimento gestor={gestor} /> : null}
        </div>
      </div>
      {janela}
      {aviso
        ? createPortal(
            <div className="dash3">
              <div className="toast" role="status" aria-live="polite">
                {aviso.texto}
              </div>
            </div>,
            document.body,
          )
        : null}
    </ContextoDoDashboard.Provider>
  );
}

function Abas({
  abas,
  aba,
  aoMudar,
}: {
  abas: readonly Aba[];
  aba: Aba;
  aoMudar: (a: Aba) => void;
}) {
  const t = useT();
  const nav = useRef<HTMLElement>(null);
  const teclar = (e: React.KeyboardEvent) => {
    const n = abas.indexOf(aba);
    const alvo = {
      Home: 0,
      End: abas.length - 1,
      ArrowRight: (n + 1) % abas.length,
      ArrowLeft: (n + abas.length - 1) % abas.length,
    }[e.key];
    const nova = alvo === undefined ? undefined : abas[alvo];
    if (!nova) return;
    e.preventDefault();
    aoMudar(nova);
    nav.current?.querySelector<HTMLElement>(`#dash3-aba-${nova}`)?.focus({ preventScroll: true });
  };
  return (
    <nav
      ref={nav}
      className="tabs"
      role="tablist"
      aria-label={t("Áreas do dashboard")}
      onKeyDown={teclar}
    >
      {abas.map((a) => (
        <button
          key={a}
          type="button"
          className="tab"
          role="tab"
          id={`dash3-aba-${a}`}
          aria-controls="dash3-painel"
          aria-label={t(NOME_DA_ABA[a])}
          aria-selected={a === aba}
          tabIndex={a === aba ? 0 : -1}
          onClick={() => aoMudar(a)}
        >
          <Icone nome={ICONE_DA_ABA[a]} />
          {a === "ia" ? (
            <>
              <span className="tab-long">{t(NOME_DA_ABA[a])}</span>
              <span className="tab-short">{t("IA")}</span>
            </>
          ) : (
            t(NOME_DA_ABA[a])
          )}
        </button>
      ))}
    </nav>
  );
}

function Topo({
  escolha,
  funis,
  agentes,
  aoMudar,
}: {
  escolha: Escolha;
  funis: Opcao[];
  agentes: Opcao[];
  aoMudar: (e: Escolha) => void;
}) {
  const t = useT();
  const f = useFormato();
  const cache = useQueryClient();
  const { de, ate, filtros, abrir, avisar } = useDashboard();
  const rotulos: Record<Periodo, string> = {
    "7d": t("Últimos 7 dias"),
    "30d": t("Últimos 30 dias"),
    mes: t("Este mês"),
    custom: t("Período personalizado"),
  };
  const nomeDe = (lista: Opcao[], v: string | undefined) =>
    lista.find((o) => o.valor === v)?.rotulo ?? t("Todos");

  const exportar = () => {
    const { aba } = escolha;
    const dados = cache.getQueryData(["dashboard", ROTA_DA_ABA[aba], { de, ate, ...filtros }]);
    if (!dados) {
      avisar(t("Aguarde os dados carregarem para exportar."));
      return;
    }
    const agora = (dados as { agora: string }).agora;
    const dono = filtros.responsavel;
    const cabecalho: Celula[][] = [
      [t("Aba"), t(NOME_DA_ABA[aba])],
      [t("Período inicial"), de],
      [t("Período final"), ate],
      [t("Atualizado em"), f.quando(agora)],
      ...(aba === "geral" ? [[t("Funil"), nomeDe(funis, filtros.funil)]] : []),
      ...(aba === "ia"
        ? [[t("Agente"), nomeDe(agentes, filtros.agente)]]
        : [
            [
              t("Responsável"),
              dono === undefined ? t("Todos") : dono === "sem" ? t("Sem responsável") : dono,
            ],
          ]),
      [
        t("Origem ou canal"),
        filtros.origem !== undefined || filtros.canal
          ? f.origem(filtros.origem ?? filtros.canal ?? "")
          : t("Todos"),
      ],
      [],
      [t("Indicador"), t("Valor"), t("Base temporal")],
    ];
    baixarCsv(`dashboard ${t(NOME_DA_ABA[aba])}`, [...cabecalho, ...resumo(aba, dados)]);
    avisar(t("Resumo da aba exportado."));
  };

  const resumo = (aba: Aba, dados: unknown): Celula[][] => {
    const [noPeriodo, agora, semBase] = [t("Período"), t("Agora"), f.semBase];
    const casas = (v: number | null) => (v === null ? semBase : Math.round(v * 100) / 100);
    if (aba === "geral") {
      const { atual: a, carteira: c, moeda } = dados as VisaoGeralPayload;
      return [
        [`${t("Valor vendido")} (${moeda})`, a.valor_ganho / 100, noPeriodo],
        [t("Novos leads"), a.criados, noPeriodo],
        [t("Negócios ganhos"), a.ganhos, noPeriodo],
        [t("Negócios perdidos"), a.perdidos, noPeriodo],
        [`${t("Taxa de ganho")} (%)`, casas(razao(a.ganhos, a.ganhos + a.perdidos)), noPeriodo],
        [
          `${t("Ticket médio")} (${moeda})`,
          casas(a.ganhos ? a.valor_ganho / a.ganhos / 100 : null),
          noPeriodo,
        ],
        [
          `${t("Ciclo mediano")} (h)`,
          casas(a.ciclo_minutos === null ? null : a.ciclo_minutos / 60),
          noPeriodo,
        ],
        [`${t("Carteira aberta")} (${moeda})`, c.valor / 100, agora],
        [t("Negócios abertos"), c.quantidade, agora],
      ];
    }
    if (aba === "ia") {
      const { atual: a } = dados as IaPayload;
      return [
        [t("Conversas com IA"), a.conversas, noPeriodo],
        [t("Encerradas com IA"), a.encerradas, noPeriodo],
        [t("Encerradas sem humano"), a.sem_humano, noPeriodo],
        [`${t("Encerradas sem humano")} (%)`, casas(razao(a.sem_humano, a.encerradas)), noPeriodo],
        [t("Transferidas à equipe"), a.transferidas, noPeriodo],
        [t("Créditos utilizados"), a.creditos, noPeriodo],
      ];
    }
    const { atual: a, fila, ativas } = dados as AtendimentoPayload;
    return [
      [t("Entradas no atendimento"), a.entradas, noPeriodo],
      [`${t("Primeira resposta humana")} (min)`, casas(a.resposta_min), noPeriodo],
      [t("Atendimentos encerrados"), a.encerradas, noPeriodo],
      [`${t("Tempo até encerrar")} (min)`, casas(a.duracao_min), noPeriodo],
      [t("Conversas na fila"), fila.total, agora],
      [t("Em atendimento"), ativas, agora],
    ];
  };

  return (
    <div className="page-header">
      <div>
        <h1>{t("Dashboard")}</h1>
        <p className="page-description">
          {t("Resultados, inteligência artificial e atendimento em uma só visão.")}
        </p>
      </div>
      <div className="header-actions">
        <Seletor
          className="ghost"
          icone="calendar"
          rotulo={t("Período")}
          valor={escolha.periodo}
          opcoes={PERIODOS.map((p) => ({ valor: p, rotulo: rotulos[p] }))}
          rodape={t("Período aplicado aos resultados. Blocos “Agora” permanecem atuais.")}
          aoMudar={(p) =>
            p === "custom"
              ? abrir(
                  <PeriodoPersonalizado
                    aoAplicar={(inicio, fim) =>
                      aoMudar({ ...escolha, periodo: "custom", de: inicio, ate: fim })
                    }
                  />,
                )
              : aoMudar({ ...escolha, periodo: p as Periodo })
          }
        >
          {escolha.periodo === "custom" ? f.intervalo(de, ate) : rotulos[escolha.periodo]}
          <Icone nome="chevron" className="chevron" />
        </Seletor>
        <Botao
          className="ghost"
          icone="download"
          aria-label={t("Exportar resumo do dashboard")}
          onClick={exportar}
        >
          <span className="export-label">{t("Exportar")}</span>
        </Botao>
      </div>
    </div>
  );
}
