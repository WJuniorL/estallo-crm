"use client";

import { useState } from "react";

import { useT } from "@/hooks/i18n/useT";
import {
  type Conversa,
  diferenca,
  type IaPayload,
  type Lista,
  periodoAnterior,
  razao,
  serieDiaria,
} from "@/lib/metrics/dashboard";

import { useComparacao, useDashboard, useFormato, useParametros } from "./contexto";
import { FiltroDeCanal } from "./filtros";
import { Grafico } from "./Grafico";
import { Icone } from "./icones";
import { DadosDoGrafico, ListaDeConversas, ListaDeCreditos, TabelaDeConversas } from "./janelas";
import { Moldura } from "./Moldura";
import {
  Alternador,
  Botao,
  Cabecalho,
  Espera,
  Filtro,
  Indicador,
  Linha,
  type Opcao,
  Tabela,
  usePainel,
  Variacao,
} from "./pecas";

/** A cor da equipe na barra dividida, a mesma do modelo. */
const CINZA = "#58717e";
const CORES = ["var(--d-blue)", "#3b8dac", "#8cb4c5"];

export function InteligenciaArtificial({ agentes }: { agentes: Opcao[] }) {
  const t = useT();
  const { filtros, mudarFiltros } = useDashboard();
  const painel = usePainel<IaPayload>("ia", useParametros());
  return (
    <Moldura
      aba="ia"
      painel={painel}
      registro
      filtros={
        <>
          <Filtro
            rotulo={t("Agente de IA")}
            todos={t("Todos os agentes")}
            icone="bot"
            opcoes={agentes}
            valor={filtros.agente}
            aoMudar={(agente) => mudarFiltros({ ...filtros, agente })}
          />
          <FiltroDeCanal />
        </>
      }
    >
      {(d) => (
        <>
          <Indicadores d={d} />
          <div className="dashboard-grid">
            <Evolucao d={d} />
            <Encerramentos d={d} />
          </div>
          <div className="row-two">
            <PorAgente d={d} />
            <DistribuicaoDeCreditos d={d} />
          </div>
          <Transferencias />
        </>
      )}
    </Moldura>
  );
}

function Indicadores({ d }: { d: IaPayload }) {
  const t = useT();
  const f = useFormato();
  const { abrir } = useDashboard();
  const { ligada } = useComparacao(d.historico_desde);
  const { atual: a, anterior: p } = d;
  const autonomia = razao(a.sem_humano, a.encerradas);
  // Transferir mais ou gastar mais não é melhor nem pior: a diferença aparece sem cor.
  const neutra = (antes: number, texto: () => string) =>
    ligada ? (
      <span className="delta neutral">{antes ? texto() : t("Sem base anterior")}</span>
    ) : null;
  const comSinal = (v: number, casas = 0) => `${v >= 0 ? "+" : ""}${f.numero(v, casas)}`;
  return (
    <section className="metrics" aria-label={t("Indicadores de inteligência artificial")}>
      <Indicador
        rotulo={t("Conversas com IA")}
        valor={f.numero(a.conversas)}
        icone="chat"
        contexto={t("primeira resposta no período")}
        variacao={ligada ? <Variacao d={diferenca(a.conversas, p.conversas)} /> : null}
        aoAbrir={() =>
          abrir(<ListaDeConversas tipo="ia" titulo={t("Conversas atendidas pela IA")} />)
        }
      />
      <Indicador
        rotulo={t("Encerradas sem humano")}
        valor={f.percentual(autonomia)}
        icone="check"
        contexto={`${f.numero(a.sem_humano)} ${t("de")} ${f.numero(a.encerradas)} ${t("encerradas")}`}
        variacao={
          ligada ? (
            <Variacao
              d={diferenca(autonomia, razao(p.sem_humano, p.encerradas), { pontos: true })}
              pontos
            />
          ) : null
        }
        aoAbrir={() =>
          abrir(
            <ListaDeConversas tipo="sem_humano" titulo={t("Encerradas sem participação humana")} />,
          )
        }
      />
      <Indicador
        rotulo={t("Transferidas à equipe")}
        valor={f.numero(a.transferidas)}
        icone="users"
        contexto={t("conversas distintas")}
        variacao={neutra(
          p.transferidas,
          () => `${comSinal(a.transferidas - p.transferidas)} ${t("vs. anterior")}`,
        )}
        aoAbrir={() =>
          abrir(<ListaDeConversas tipo="transferidas" titulo={t("Transferências para a equipe")} />)
        }
      />
      <Indicador
        rotulo={t("Créditos utilizados")}
        valor={f.numero(a.creditos)}
        icone="coins"
        contexto={t("pelos agentes conversacionais")}
        variacao={neutra(
          p.creditos,
          () => `${comSinal(((a.creditos - p.creditos) / p.creditos) * 100, 1)}%`,
        )}
        aoAbrir={() => abrir(<ListaDeCreditos total={a.creditos} />)}
      />
    </section>
  );
}

function Evolucao({ d }: { d: IaPayload }) {
  const t = useT();
  const f = useFormato();
  const { de, ate, abrir } = useDashboard();
  const { ligada } = useComparacao(d.historico_desde);
  const [modo, setModo] = useState<"conversas" | "creditos">("conversas");
  const creditos = modo === "creditos";
  const antes = periodoAnterior(de, ate);
  const serie = (janela: "atual" | "anterior", inicio: string, fim: string) =>
    serieDiaria(
      d.serie.filter((s) => s.janela === janela),
      inicio,
      fim,
      (s) => s[modo],
    );
  const pontos = serie("atual", de, ate);
  const segunda = ligada ? serie("anterior", antes.de, antes.ate) : null;
  return (
    <section className="panel">
      <Cabecalho
        titulo={creditos ? t("Consumo de créditos") : t("Atuação da inteligência artificial")}
        texto={
          creditos
            ? t("Créditos debitados pelos agentes conversacionais.")
            : t("Conversas pela primeira resposta da IA.")
        }
      >
        <Alternador
          rotulo={t("Evolução da IA")}
          valor={modo}
          aoMudar={setModo}
          opcoes={[
            ["conversas", t("Conversas")],
            ["creditos", t("Créditos")],
          ]}
        />
      </Cabecalho>
      <div className="panel-body">
        <Grafico
          resumo={creditos ? t("Créditos por dia") : t("Volume diário")}
          pontos={pontos}
          segunda={segunda}
          rotulo={t("Período atual")}
          rotuloDaSegunda={t("Período anterior")}
          colunas={creditos}
          valor={f.numero}
        />
      </div>
      <div className="panel-footer">
        <span>
          {creditos
            ? t("Débitos efetivos, sem estimativa em reais.")
            : t("Cada conversa é contada uma única vez.")}
        </span>
        <Botao
          className="text-btn compact"
          onClick={() =>
            abrir(
              <DadosDoGrafico
                pontos={pontos}
                segunda={segunda}
                rotulos={[creditos ? t("Créditos") : t("Conversas com IA"), t("Período anterior")]}
                valor={f.numero}
                comparacao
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

function Encerramentos({ d }: { d: IaPayload }) {
  const t = useT();
  const f = useFormato();
  const { abrir } = useDashboard();
  const { encerradas: total, sem_humano: sozinha, transferidas } = d.atual;
  const comHumano = total - sozinha;
  const largura = (n: number) => `${total ? (n / total) * 100 : 0}%`;
  return (
    <section className="panel">
      <Cabecalho
        titulo={t("Encerramentos com IA")}
        texto={t("Conversas com IA encerradas no período.")}
      />
      <div className="panel-body">
        <div className="portfolio-total">
          <div>
            <div className="portfolio-value">{f.numero(total)}</div>
            <div className="portfolio-caption">{t("conversas encerradas no período")}</div>
          </div>
          <Icone nome="chat" />
        </div>
        <div
          className="split-bar"
          role="img"
          aria-label={`${t("Sem participação humana")}: ${sozinha}. ${t("Com participação humana")}: ${comHumano}`}
        >
          <span style={{ width: largura(sozinha), background: "var(--d-blue)" }} />
          <span style={{ width: largura(comHumano), background: CINZA }} />
        </div>
        <button
          type="button"
          className="card-button"
          onClick={() =>
            abrir(
              <ListaDeConversas
                tipo="sem_humano"
                titulo={t("Encerradas sem participação humana")}
              />,
            )
          }
        >
          <div className="credit-key">
            <span>
              <i />
              {t("Sem participação humana")}
            </span>
            <strong>{f.numero(sozinha)}</strong>
          </div>
        </button>
        <button
          type="button"
          className="card-button"
          onClick={() =>
            abrir(
              <ListaDeConversas
                tipo="com_humano"
                titulo={t("Encerradas com participação humana")}
              />,
            )
          }
        >
          <div className="credit-key">
            <span>
              <i style={{ background: CINZA }} />
              {t("Com participação humana")}
            </span>
            <strong>{f.numero(comHumano)}</strong>
          </div>
        </button>
        <p className="scope-caption">
          {t("A participação humana considera transferências e respostas da equipe.")}
        </p>
        <div className="snapshot-alerts">
          <div className="stat-inline">
            <strong style={{ color: "var(--color-text)" }}>{f.numero(transferidas)}</strong>
            <span>{t("transferidas no período")}</span>
          </div>
          <div className="stat-inline">
            <strong style={{ color: "var(--color-text)" }}>{f.numero(d.com_ia_agora)}</strong>
            <span>{t("com IA agora")}</span>
          </div>
        </div>
      </div>
    </section>
  );
}

function PorAgente({ d }: { d: IaPayload }) {
  const t = useT();
  const f = useFormato();
  const { abrir } = useDashboard();
  return (
    <section className="panel">
      <Cabecalho
        titulo={t("Desempenho por agente")}
        texto={t("Volume e consumo com a mesma base dos indicadores.")}
      />
      <Tabela
        topo={16}
        numericas={1}
        colunas={[t("Agente"), t("Conversas"), t("Sem humano"), t("Transferidas"), t("Créditos")]}
      >
        {d.agentes.map((a) => (
          <Linha
            key={a.id}
            aoAbrir={() =>
              abrir(
                <ListaDeConversas
                  tipo="ia"
                  agente={a.id}
                  titulo={`${t("Conversas")} · ${a.nome}`}
                />,
              )
            }
          >
            <td>
              <div className="person">
                <span className="source-icon" style={{ margin: 0 }}>
                  <Icone nome="bot" />
                </span>
                <span>
                  <strong>{a.nome}</strong>
                  <div className="table-cell-sub">{t("Agente conversacional")}</div>
                </span>
              </div>
            </td>
            <td className="numeric">{f.numero(a.conversas)}</td>
            <td className="numeric">
              {f.percentual(razao(a.sem_humano, a.encerradas))}
              <div className="table-cell-sub">
                {f.numero(a.sem_humano)} {t("de")} {f.numero(a.encerradas)} {t("encerradas")}
              </div>
            </td>
            <td className="numeric">{f.numero(a.transferidas)}</td>
            <td className="numeric">
              <strong>{f.numero(a.creditos)}</strong>
            </td>
          </Linha>
        ))}
      </Tabela>
      <div className="panel-footer">
        <span>{t("Dados dos agentes conversacionais selecionados.")}</span>
      </div>
    </section>
  );
}

function DistribuicaoDeCreditos({ d }: { d: IaPayload }) {
  const t = useT();
  const f = useFormato();
  const total = d.atual.creditos;
  const cor = (i: number) => CORES[i % CORES.length];
  return (
    <section className="panel">
      <Cabecalho
        titulo={t("Distribuição de créditos")}
        texto={t("Consumo por agente no período.")}
      />
      <div className="panel-body">
        <div className="credit-context">
          <div>
            <strong>{f.numero(total)}</strong>
            <span className="unit">{t("créditos")}</span>
          </div>
          <Icone nome="coins" />
        </div>
        <div className="split-bar" aria-hidden="true">
          {d.agentes.map((a, i) => (
            <span
              key={a.id}
              style={{ width: `${razao(a.creditos, total) ?? 0}%`, background: cor(i) }}
            />
          ))}
        </div>
        {d.agentes.map((a, i) => (
          <div key={a.id} className="credit-key">
            <span>
              <i style={{ background: cor(i) }} />
              {a.nome}
            </span>
            <strong>
              {f.numero(a.creditos)}{" "}
              <span className="muted" style={{ fontWeight: 400 }}>
                · {total ? f.percentual(razao(a.creditos, total)) : "—"}
              </span>
            </strong>
          </div>
        ))}
        <p className="scope-caption">
          {t("Consumo efetivo, distribuído entre os agentes selecionados.")}
        </p>
      </div>
    </section>
  );
}

function Transferencias() {
  const t = useT();
  const f = useFormato();
  const { abrir } = useDashboard();
  const { data, isError, refetch } = usePainel<Lista<Conversa>>("conversas", {
    ...useParametros(),
    tipo: "transferidas",
    limite: "5",
  });
  return (
    <section className="panel attention">
      <Cabecalho
        titulo={t("Transferências para a equipe")}
        texto={t("Acompanhe as conversas encaminhadas pela IA.")}
      >
        <Botao
          className="text-btn compact"
          onClick={() =>
            abrir(
              <ListaDeConversas tipo="transferidas" titulo={t("Transferências para a equipe")} />,
            )
          }
        >
          {t("Ver todas")}
        </Botao>
      </Cabecalho>
      <div style={{ marginTop: 16 }}>
        {data ? (
          <TabelaDeConversas lista={data} modo="transferencia" />
        ) : (
          <Espera erro={isError} tentar={refetch} />
        )}
      </div>
      <div className="panel-footer">
        <span>
          {data ? `${f.numero(data.linhas.length)} ${t("de")} ${f.numero(data.total)}` : "—"}{" "}
          {t("transferências no período")}
        </span>
        <span>{t("Ordenadas da mais recente para a mais antiga")}</span>
      </div>
    </section>
  );
}
