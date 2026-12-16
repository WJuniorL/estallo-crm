"use client";

import { useEffect, useState } from "react";

import { useT } from "@/hooks/i18n/useT";
import {
  type AtendimentoPayload,
  type Conversa,
  diferenca,
  type LinhaDaEquipe,
  type Lista,
  razao,
  serieDiaria,
} from "@/lib/metrics/dashboard";

import { useComparacao, useDashboard, useFormato, useParametros } from "./contexto";
import { canaisDoFiltro, FiltroDeCanal, FiltroDeResponsavel, useAtendentes } from "./filtros";
import { Grafico } from "./Grafico";
import { Icone } from "./icones";
import { Criterios, DadosDoGrafico, ListaDeConversas, TabelaDeConversas } from "./janelas";
import { Moldura } from "./Moldura";
import {
  Agora,
  Botao,
  Cabecalho,
  Espera,
  Indicador,
  Linha,
  Pessoa,
  Tabela,
  usePainel,
  Variacao,
} from "./pecas";

/** A fila é do momento: o painel se atualiza sozinho a cada minuto. */
const MINUTO = 60_000;

export function Atendimento({ gestor }: { gestor: boolean }) {
  const painel = usePainel<AtendimentoPayload>("atendimento", useParametros(), MINUTO);
  return (
    <Moldura
      aba="atendimento"
      painel={painel}
      registro
      filtros={
        <>
          {gestor ? <FiltroDeResponsavel /> : null}
          <FiltroDeCanal />
        </>
      }
    >
      {(d) => (
        <>
          <Indicadores d={d} />
          <div className="dashboard-grid">
            <Movimento d={d} />
            <Fila d={d} />
          </div>
          <div className="row-two">
            <Equipe d={d} gestor={gestor} />
            <Canais d={d} />
          </div>
          <Aguardando naFila={d.fila.total} />
        </>
      )}
    </Moldura>
  );
}

function Indicadores({ d }: { d: AtendimentoPayload }) {
  const t = useT();
  const f = useFormato();
  const { abrir } = useDashboard();
  const { ligada } = useComparacao(d.historico_desde);
  const { atual: a, anterior: p } = d;
  const variacao = (x: number | null, y: number | null, menorMelhor = false) =>
    ligada ? <Variacao d={diferenca(x, y, { menorMelhor })} /> : null;
  const encerradas = () =>
    abrir(<ListaDeConversas tipo="encerradas" titulo={t("Atendimentos encerrados")} />);
  return (
    <section className="metrics" aria-label={t("Indicadores de atendimento")}>
      <Indicador
        rotulo={t("Entradas no atendimento")}
        valor={f.numero(a.entradas)}
        icone="inbox"
        contexto={t("na fila humana")}
        variacao={variacao(a.entradas, p.entradas)}
        aoAbrir={() =>
          abrir(<ListaDeConversas tipo="entradas" titulo={t("Entradas no atendimento")} />)
        }
      />
      <Indicador
        rotulo={t("Primeira resposta humana")}
        valor={f.tempo(a.resposta_min)}
        icone="clock"
        contexto={`${t("mediana")} · ${f.numero(a.respondidas)} ${t("respondidas")}`}
        variacao={variacao(a.resposta_min, p.resposta_min, true)}
        aoAbrir={() =>
          abrir(
            <ListaDeConversas
              tipo="respondidas"
              titulo={t("Conversas com primeira resposta humana")}
            />,
          )
        }
      />
      <Indicador
        rotulo={t("Atendimentos encerrados")}
        valor={f.numero(a.encerradas)}
        icone="check"
        contexto={t("conversas no período")}
        variacao={variacao(a.encerradas, p.encerradas)}
        aoAbrir={encerradas}
      />
      <Indicador
        rotulo={t("Tempo até encerrar")}
        valor={f.tempo(a.duracao_min)}
        icone="history"
        contexto={t("mediana desde a entrada na fila")}
        variacao={variacao(a.duracao_min, p.duracao_min, true)}
        aoAbrir={encerradas}
      />
    </section>
  );
}

function Movimento({ d }: { d: AtendimentoPayload }) {
  const t = useT();
  const f = useFormato();
  const { de, ate, abrir } = useDashboard();
  const entradas = serieDiaria(d.serie, de, ate, (s) => s.entradas);
  const encerradas = serieDiaria(d.serie, de, ate, (s) => s.encerradas);
  return (
    <section className="panel">
      <Cabecalho
        titulo={t("Movimento do atendimento")}
        texto={t("Entradas na fila humana e conversas encerradas.")}
      />
      <div className="panel-body">
        <Grafico
          resumo={t("Volume diário")}
          pontos={entradas}
          segunda={encerradas}
          duasSeries
          rotulo={t("Entradas")}
          rotuloDaSegunda={t("Encerramentos")}
          valor={f.numero}
        />
      </div>
      <div className="panel-footer">
        <span>
          {f.numero(d.atual.entradas)} {d.atual.entradas === 1 ? t("entrada") : t("entradas")} ·{" "}
          {f.numero(d.atual.encerradas)} {t("encerramentos no período")}
        </span>
        <Botao
          className="text-btn compact"
          onClick={() =>
            abrir(
              <DadosDoGrafico
                pontos={entradas}
                segunda={encerradas}
                rotulos={[t("Entradas na fila"), t("Encerramentos")]}
                valor={f.numero}
                comparacao={false}
              />,
            )
          }
        >
          {t("Ver dados")}
        </Botao>
      </div>
    </section>
  );
}

function Fila({ d }: { d: AtendimentoPayload }) {
  const t = useT();
  const f = useFormato();
  const { abrir } = useDashboard();
  const faixas = [
    [t("Até 5 min"), t("De 0 a 5 minutos · agora")],
    [t("5–15 min"), t("De 5 a 15 minutos · agora")],
    [t("15–30 min"), t("De 15 a 30 minutos · agora")],
    [t("30+ min"), t("Há 30 minutos ou mais")],
  ] as const;
  const maior = Math.max(1, ...d.fila.faixas);
  return (
    <section className="panel">
      <Cabecalho
        titulo={t("Fila de atendimento")}
        texto={t("Tempo desde a entrada na fila humana.")}
      >
        <Agora />
      </Cabecalho>
      <div className="panel-body">
        <div className="portfolio-total">
          <div>
            <div className="portfolio-value">{f.numero(d.fila.total)}</div>
            <div className="portfolio-caption">{t("conversas aguardando atendimento")}</div>
          </div>
          <Icone nome="inbox" />
        </div>
        {faixas.map(([rotulo, subtitulo], i) => {
          const n = d.fila.faixas[i] ?? 0;
          return (
            <button
              key={rotulo}
              type="button"
              className="card-button"
              onClick={() =>
                abrir(
                  <ListaDeConversas
                    tipo="faixa"
                    chave={String(i)}
                    titulo={t("Conversas por tempo de espera")}
                    subtitulo={subtitulo}
                  />,
                )
              }
            >
              <span className="queue-bar-row">
                <span className="muted">{rotulo}</span>
                <span className="queue-bar">
                  <span
                    style={{
                      width: `${(n / maior) * 100}%`,
                      background: i === 3 ? "var(--d-amber)" : undefined,
                    }}
                  />
                </span>
                <span className="numeric">{f.numero(n)}</span>
              </span>
            </button>
          );
        })}
        <div className="snapshot-alerts">
          <button
            type="button"
            className="snapshot-alert"
            onClick={() =>
              abrir(
                <ListaDeConversas
                  tipo="ativas"
                  titulo={t("Conversas em atendimento agora")}
                  subtitulo={t("Situação atual · independente do período")}
                />,
              )
            }
          >
            <strong style={{ color: "var(--color-text)" }}>{f.numero(d.ativas)}</strong>
            <span>{t("Em atendimento agora")}</span>
          </button>
          <button type="button" className="snapshot-alert" onClick={() => abrir(<FilaCompleta />)}>
            <strong>
              {d.fila.maior_espera_min === null ? "—" : f.tempo(d.fila.maior_espera_min)}
            </strong>
            <span>{t("Maior espera na fila")}</span>
          </button>
        </div>
      </div>
    </section>
  );
}

function FilaCompleta() {
  const t = useT();
  return (
    <ListaDeConversas
      tipo="fila"
      titulo={t("Fila de atendimento")}
      subtitulo={t("Situação atual · ordenada pela maior espera")}
    />
  );
}

const ZERADA = { ativas: 0, encerradas: 0, respondidas: 0, resposta_min: null };

function Equipe({ d, gestor }: { d: AtendimentoPayload; gestor: boolean }) {
  const t = useT();
  const f = useFormato();
  const { abrir, filtros } = useDashboard();
  const atendentes = useAtendentes(gestor);
  const nomes = new Map<string | null, string | null>([
    ...Object.entries(d.nomes),
    ...atendentes.map((a) => [a.id, a.nome] as const),
  ]);
  // Quem está na equipe aparece mesmo zerado; quem já saiu aparece se deixou número no período.
  const ids = new Set<string | null>([
    ...atendentes.map((a) => a.id),
    ...d.equipe.map((e) => e.user_id),
  ]);
  ids.delete(null);
  const alvo = filtros.responsavel;
  const linhas: LinhaDaEquipe[] = [...ids, null]
    .filter((id) => !alvo || (alvo === "sem" ? id === null : id === alvo))
    .map((id) => d.equipe.find((e) => e.user_id === id) ?? { user_id: id, ...ZERADA });
  return (
    <section className="panel">
      <Cabecalho
        titulo={t("Visão da equipe")}
        texto={t("Carga atual e entregas realizadas no período.")}
      />
      <Tabela
        topo={16}
        numericas={1}
        colunas={[t("Atendente"), t("Ativas agora"), t("Encerradas"), t("1ª resposta")]}
      >
        {linhas.map((e) => {
          const nome = e.user_id
            ? (nomes.get(e.user_id) ?? t("Pessoa sem nome"))
            : t("Sem responsável");
          return (
            <Linha
              key={e.user_id ?? "sem"}
              aoAbrir={() =>
                abrir(
                  <ListaDeConversas
                    tipo="equipe"
                    chave={e.user_id ?? ""}
                    titulo={`${t("Conversas")} · ${nome}`}
                    subtitulo={t("Em atendimento agora e encerradas pela equipe no período")}
                  />,
                )
              }
            >
              <td>
                <Pessoa id={e.user_id} nome={nome} />
              </td>
              <td className="numeric">{f.numero(e.ativas)}</td>
              <td className="numeric">{f.numero(e.encerradas)}</td>
              <td className="numeric">
                <strong>{f.tempo(e.resposta_min)}</strong>
                <div className="table-cell-sub">
                  {f.numero(e.respondidas)} {t("respondidas")}
                </div>
              </td>
            </Linha>
          );
        })}
      </Tabela>
      <div className="panel-footer">
        <span>{t("Primeira resposta: mediana, em tempo corrido.")}</span>
        <Botao
          className="text-btn compact"
          icone="info"
          onClick={() => abrir(<Criterios aba="atendimento" />)}
        >
          {t("Ver critérios")}
        </Botao>
      </div>
    </section>
  );
}

function Canais({ d }: { d: AtendimentoPayload }) {
  const t = useT();
  const f = useFormato();
  const { abrir, filtros } = useDashboard();
  const total = d.atual.entradas;
  return (
    <section className="panel">
      <Cabecalho
        titulo={t("Distribuição por canal")}
        texto={t("Entradas no atendimento humano.")}
      />
      <div className="panel-body">
        <div className="loss-total">
          <strong>
            {f.numero(total)} {total === 1 ? t("entrada") : t("entradas")}
          </strong>
          <span>{t("no período")}</span>
        </div>
        <div className="loss-list">
          {canaisDoFiltro(filtros.canal).map(({ valor, rotulo }) => {
            const n = d.canais.find((c) => c.canal === valor)?.entradas ?? 0;
            const parte = razao(n, total);
            return (
              <button
                key={valor}
                type="button"
                className="card-button"
                onClick={() =>
                  abrir(
                    <ListaDeConversas
                      tipo="canal"
                      chave={valor}
                      titulo={`${t("Entradas")} · ${rotulo}`}
                    />,
                  )
                }
              >
                <span className="loss-item">
                  <span className="loss-name">{rotulo}</span>
                  <span className="loss-val">
                    {f.numero(n)} · {parte === null ? "—" : f.percentual(parte)}
                  </span>
                  <span className="small-bar">
                    <span style={{ width: `${parte ?? 0}%`, background: "var(--d-blue)" }} />
                  </span>
                </span>
              </button>
            );
          })}
        </div>
        <p className="scope-caption">
          {t("A primeira resposta da IA não é contabilizada como resposta da equipe.")}
        </p>
      </div>
    </section>
  );
}

function Aguardando({ naFila }: { naFila: number }) {
  const t = useT();
  const f = useFormato();
  const { abrir } = useDashboard();
  const [texto, setTexto] = useState("");
  const [busca, setBusca] = useState("");
  useEffect(() => {
    const prazo = setTimeout(() => setBusca(texto.trim()), 300);
    return () => clearTimeout(prazo);
  }, [texto]);
  const { data, isError, refetch } = usePainel<Lista<Conversa>>(
    "conversas",
    { ...useParametros(), tipo: "fila", limite: "5", busca: busca || undefined },
    MINUTO,
  );
  return (
    <section className="panel attention">
      <Cabecalho
        titulo={t("Conversas aguardando atendimento")}
        texto={t("Prioridade de leitura pela maior espera.")}
      >
        <Agora />
      </Cabecalho>
      <div className="table-tools">
        <label className="mini-search">
          <Icone nome="search" />
          <input
            type="search"
            maxLength={100}
            aria-label={t("Buscar na fila")}
            placeholder={t("Buscar conversa ou responsável...")}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
          />
        </label>
        <span className="subtle" style={{ fontSize: ".9375rem" }}>
          {f.numero(naFila)} {t("na fila")}
        </span>
      </div>
      <div>
        {data ? (
          <TabelaDeConversas lista={data} modo="fila" />
        ) : (
          <Espera erro={isError} tentar={refetch} />
        )}
      </div>
      <div className="panel-footer">
        <span>{t("As conversas na fila não dependem do período selecionado.")}</span>
        <Botao className="text-btn compact" onClick={() => abrir(<FilaCompleta />)}>
          {t("Ver fila completa")}
        </Botao>
      </div>
    </section>
  );
}
