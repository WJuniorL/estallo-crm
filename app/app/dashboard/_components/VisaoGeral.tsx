"use client";

import { useRef, useState } from "react";

import { useT } from "@/hooks/i18n/useT";
import {
  diferenca,
  type Lista,
  type Oportunidade,
  periodoAnterior,
  razao,
  serieDiaria,
  type VisaoGeralPayload,
} from "@/lib/metrics/dashboard";
import { rotuloDoMotivoDePerda } from "@/lib/schemas/leads";

import { useComparacao, useDashboard, useFormato, useParametros } from "./contexto";
import { Grafico } from "./Grafico";
import { Icone, type NomeDoIcone } from "./icones";
import { Criterios, DadosDoGrafico, ListaDeOportunidades, TabelaDeOportunidades } from "./janelas";
import { Moldura } from "./Moldura";
import {
  Agora,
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
  Vazio,
  Variacao,
} from "./pecas";
import { FiltroDeResponsavel } from "./filtros";

type Atencao = "parados" | "sem_dono";

export function VisaoGeral({ funis, gestor }: { funis: Opcao[]; gestor: boolean }) {
  const t = useT();
  const f = useFormato();
  const { filtros, mudarFiltros } = useDashboard();
  const painel = usePainel<VisaoGeralPayload>("visao-geral", useParametros());
  const [atencao, setAtencao] = useState<Atencao>("parados");
  const alvo = useRef<HTMLElement>(null);
  const irParaAtencao = (a: Atencao) => {
    setAtencao(a);
    const calmo = matchMedia("(prefers-reduced-motion: reduce)").matches;
    alvo.current?.scrollIntoView({ behavior: calmo ? "instant" : "smooth", block: "center" });
  };
  const moedas = painel.data?.moedas ?? [];
  return (
    <Moldura
      aba="geral"
      painel={painel}
      filtros={
        <>
          <Filtro
            rotulo={t("Funil")}
            todos={t("Todos os funis")}
            icone="funnel"
            opcoes={funis}
            valor={filtros.funil}
            aoMudar={(funil) => mudarFiltros({ ...filtros, funil })}
          />
          {gestor ? <FiltroDeResponsavel /> : null}
          <Filtro
            rotulo={t("Origem ou canal")}
            todos={t("Todas as origens")}
            icone="source"
            opcoes={[
              ...(painel.data?.opcoes_de_origem ?? []).map((o) => ({
                valor: o,
                rotulo: f.origem(o),
              })),
              { valor: "", rotulo: f.origem("") },
            ]}
            valor={filtros.origem}
            aoMudar={(origem) => mudarFiltros({ ...filtros, origem })}
          />
          {moedas.length > 1 ? (
            <Filtro
              rotulo={t("Moeda")}
              todos={t("Moeda da empresa")}
              icone="coins"
              opcoes={moedas.map((m) => ({ valor: m, rotulo: m }))}
              valor={filtros.moeda}
              aoMudar={(moeda) => mudarFiltros({ ...filtros, moeda })}
            />
          ) : null}
        </>
      }
    >
      {(d) => (
        <>
          <Indicadores d={d} />
          <div className="dashboard-grid">
            <Evolucao d={d} />
            <Carteira d={d} aoAtender={irParaAtencao} />
          </div>
          <div className="row-two">
            <Origens d={d} />
            <Perdas d={d} />
          </div>
          <PrecisamDeAtencao
            ref={alvo}
            key={atencao}
            d={d}
            grupo={atencao}
            aoTrocar={irParaAtencao}
          />
        </>
      )}
    </Moldura>
  );
}

function Indicadores({ d }: { d: VisaoGeralPayload }) {
  const t = useT();
  const f = useFormato();
  const { abrir } = useDashboard();
  const { ligada } = useComparacao(d.historico_desde);
  const { atual: a, anterior: p } = d;
  const [fechados, fechadosAntes] = [a.ganhos + a.perdidos, p.ganhos + p.perdidos];
  const [taxa, taxaAntes] = [razao(a.ganhos, fechados), razao(p.ganhos, fechadosAntes)];
  const ticket = a.ganhos ? a.valor_ganho / a.ganhos : null;
  const ticketAntes = p.ganhos ? p.valor_ganho / p.ganhos : null;
  const variacao = (x: number | null, y: number | null, pontos = false) =>
    ligada ? <Variacao d={diferenca(x, y, { pontos })} pontos={pontos} /> : null;
  return (
    <section className="metrics" aria-label={t("Indicadores comerciais")}>
      <Indicador
        rotulo={t("Valor vendido")}
        valor={f.dinheiro(a.valor_ganho, d.moeda)}
        icone="coins"
        contexto={`${f.numero(a.ganhos)} ${a.ganhos === 1 ? t("negócio ganho") : t("negócios ganhos")}`}
        variacao={variacao(a.valor_ganho, p.valor_ganho)}
        aoAbrir={() => abrir(<ListaDeOportunidades tipo="ganhos" titulo={t("Negócios ganhos")} />)}
      />
      <Indicador
        rotulo={t("Novos leads")}
        valor={f.numero(a.criados)}
        icone="users"
        contexto={t("criados no período")}
        variacao={variacao(a.criados, p.criados)}
        aoAbrir={() => abrir(<ListaDeOportunidades tipo="criados" titulo={t("Novos leads")} />)}
      />
      <Indicador
        rotulo={t("Taxa de ganho")}
        valor={f.percentual(taxa)}
        icone="target"
        contexto={`${f.numero(a.ganhos)} ${t("de")} ${f.numero(fechados)} ${t("encerrados")}`}
        variacao={variacao(taxa, taxaAntes, true)}
        aoAbrir={() =>
          abrir(<ListaDeOportunidades tipo="fechados" titulo={t("Negócios encerrados")} />)
        }
      />
      <Indicador
        rotulo={t("Ticket médio")}
        valor={f.dinheiro(ticket, d.moeda)}
        icone="ticket"
        contexto={t("por negócio ganho")}
        variacao={variacao(ticket, ticketAntes)}
        aoAbrir={() =>
          abrir(
            <ListaDeOportunidades tipo="ganhos" titulo={t("Negócios usados no ticket médio")} />,
          )
        }
      />
    </section>
  );
}

function Evolucao({ d }: { d: VisaoGeralPayload }) {
  const t = useT();
  const f = useFormato();
  const { de, ate, abrir } = useDashboard();
  const { ligada } = useComparacao(d.historico_desde);
  const [modo, setModo] = useState<"valor" | "quantidade">("valor");
  const dinheiro = modo === "valor";
  const antes = periodoAnterior(de, ate);
  const serie = (janela: "atual" | "anterior", inicio: string, fim: string) =>
    serieDiaria(
      d.serie.filter((s) => s.janela === janela),
      inicio,
      fim,
      (s) => (dinheiro ? s.valor / 100 : s.quantidade),
    );
  const pontos = serie("atual", de, ate);
  const segunda = ligada ? serie("anterior", antes.de, antes.ate) : null;
  const valor = (n: number) => (dinheiro ? f.dinheiro(n * 100, d.moeda) : f.numero(n));
  return (
    <section className="panel">
      <Cabecalho
        titulo={t("Evolução das vendas")}
        texto={t("Negócios ganhos pela data de fechamento.")}
      >
        <Alternador
          rotulo={t("Visualização de vendas")}
          valor={modo}
          aoMudar={setModo}
          opcoes={[
            ["valor", t("Valor")],
            ["quantidade", t("Quantidade")],
          ]}
        />
      </Cabecalho>
      <div className="panel-body">
        <Grafico
          resumo={dinheiro ? `${t("Valor vendido")} (${f.simbolo(d.moeda)})` : t("Volume diário")}
          pontos={pontos}
          segunda={segunda}
          rotulo={t("Período atual")}
          rotuloDaSegunda={t("Período anterior")}
          valor={valor}
          eixo={dinheiro ? f.curto : undefined}
          dinheiro={dinheiro}
        />
      </div>
      <div className="panel-footer">
        <div className="panel-note">
          <Icone nome="clock" />
          {t("Ciclo mediano")}: <strong>{f.tempo(d.atual.ciclo_minutos)}</strong>
        </div>
        <Botao
          className="text-btn compact"
          onClick={() =>
            abrir(
              <DadosDoGrafico
                pontos={pontos}
                segunda={segunda}
                rotulos={[
                  dinheiro ? t("Valor vendido") : t("Negócios ganhos"),
                  t("Período anterior"),
                ]}
                valor={valor}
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

function Carteira({ d, aoAtender }: { d: VisaoGeralPayload; aoAtender: (a: Atencao) => void }) {
  const t = useT();
  const f = useFormato();
  const { abrir } = useDashboard();
  const c = d.carteira;
  const maior = Math.max(1, ...c.etapas.map((e) => e.quantidade));
  return (
    <section className="panel">
      <Cabecalho
        titulo={t("Carteira aberta")}
        texto={t("Oportunidades em andamento neste momento.")}
      >
        <Agora />
      </Cabecalho>
      <div className="panel-body">
        <div className="portfolio-total">
          <div>
            <div className="portfolio-value">{f.dinheiro(c.valor, d.moeda)}</div>
            <div className="portfolio-caption">{t("Valor potencial em negociação")}</div>
          </div>
          <span className="portfolio-open">
            {f.numero(c.quantidade)} {c.quantidade === 1 ? t("negócio") : t("negócios")}
          </span>
        </div>
        <div className="portfolio-stages">
          {c.etapas.map((e) => (
            <button
              key={e.nome}
              type="button"
              className="stage-button"
              aria-label={`${e.nome}: ${e.quantidade} ${t("oportunidades abertas")}`}
              onClick={() =>
                abrir(
                  <ListaDeOportunidades
                    tipo="etapa"
                    chave={e.nome}
                    titulo={e.nome}
                    subtitulo={t("Carteira aberta agora · independente do período")}
                  />,
                )
              }
            >
              <div className="stage-row">
                <span className="stage-label" title={e.nome}>
                  {e.nome}
                </span>
                <span className="stage-count">{f.numero(e.quantidade)}</span>
                <div className="stage-track">
                  <div
                    className="stage-bar"
                    style={{ width: `${(e.quantidade / maior) * 100}%` }}
                  />
                </div>
              </div>
            </button>
          ))}
        </div>
        <div className="snapshot-alerts">
          <button type="button" className="snapshot-alert" onClick={() => aoAtender("sem_dono")}>
            <strong>{f.numero(c.sem_dono)}</strong>
            <span>{t("Sem responsável")}</span>
          </button>
          <button type="button" className="snapshot-alert" onClick={() => aoAtender("parados")}>
            <strong>{f.numero(c.parados)}</strong>
            <span>{t("Sem avançar há 7+ dias")}</span>
          </button>
        </div>
      </div>
    </section>
  );
}

const ICONE_DA_ORIGEM: Record<string, NomeDoIcone> = {
  whatsapp: "phone",
  instagram: "source",
  site: "link",
};

function Origens({ d }: { d: VisaoGeralPayload }) {
  const t = useT();
  const f = useFormato();
  const { abrir } = useDashboard();
  const maior = Math.max(1, ...d.origens.map((o) => o.valor));
  return (
    <section className="panel">
      <Cabecalho
        titulo={t("Resultado por origem")}
        texto={t("Compare o volume e o valor das vendas por origem.")}
      />
      {d.origens.length === 0 ? (
        <Vazio
          titulo={t("Nenhum registro neste período")}
          texto={t("Tente outro período ou ajuste os filtros.")}
        />
      ) : (
        <Tabela
          topo={16}
          numericas={1}
          colunas={[t("Origem"), t("Novos leads"), t("Ganhos / encerrados"), t("Valor vendido")]}
        >
          {d.origens.map((o) => (
            <Linha
              key={o.origem}
              aoAbrir={() =>
                abrir(
                  <ListaDeOportunidades
                    tipo="origem"
                    chave={o.origem}
                    titulo={`${t("Negócios ganhos")} · ${f.origem(o.origem)}`}
                  />,
                )
              }
            >
              <td>
                <span className="source-icon">
                  <Icone nome={ICONE_DA_ORIGEM[o.origem.toLowerCase()] ?? "users"} />
                </span>
                <strong>{f.origem(o.origem)}</strong>
              </td>
              <td className="numeric">{f.numero(o.criados)}</td>
              <td className="numeric">
                {f.numero(o.ganhos)} / {f.numero(o.fechados)}
                <div className="table-cell-sub">{f.percentual(razao(o.ganhos, o.fechados))}</div>
              </td>
              <td className="numeric">
                <strong>{f.dinheiro(o.valor, d.moeda)}</strong>
                <div className="small-bar">
                  <span style={{ width: `${(o.valor / maior) * 100}%` }} />
                </div>
              </td>
            </Linha>
          ))}
        </Tabela>
      )}
      <div className="panel-footer">
        <span>{t("Ganhos ÷ negócios encerrados na origem.")}</span>
        <Botao
          className="text-btn compact"
          icone="info"
          onClick={() => abrir(<Criterios aba="geral" />)}
        >
          {t("Como é calculado")}
        </Botao>
      </div>
    </section>
  );
}

function Perdas({ d }: { d: VisaoGeralPayload }) {
  const t = useT();
  const f = useFormato();
  const { abrir } = useDashboard();
  const total = d.atual.perdidos;
  return (
    <section className="panel">
      <Cabecalho
        titulo={t("Motivos de perda")}
        texto={t("Motivos registrados nos encerramentos do período.")}
      />
      <div className="panel-body">
        {total === 0 ? (
          <Vazio
            titulo={t("Nenhuma perda registrada")}
            texto={t("Não há negócios perdidos neste recorte.")}
          />
        ) : (
          <>
            <div className="loss-total">
              <strong>
                {f.numero(total)} {total === 1 ? t("negócio") : t("negócios")}
              </strong>
              <span>{f.dinheiro(d.atual.valor_perdido, d.moeda)}</span>
            </div>
            <div className="loss-list">
              {d.perdas.map((p) => {
                const nome = p.motivo ? t(rotuloDoMotivoDePerda(p.motivo)) : t("Não informado");
                const parte = (p.quantidade / total) * 100;
                return (
                  <button
                    key={p.motivo}
                    type="button"
                    className="card-button"
                    onClick={() =>
                      abrir(<ListaDeOportunidades tipo="perda" chave={p.motivo} titulo={nome} />)
                    }
                  >
                    <span className="loss-item">
                      <span className="loss-name">{nome}</span>
                      <span className="loss-val">
                        {f.numero(p.quantidade)} · {f.percentual(parte)}
                      </span>
                      <span className="small-bar">
                        <span style={{ width: `${parte}%` }} />
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>
    </section>
  );
}

function PrecisamDeAtencao({
  d,
  grupo,
  aoTrocar,
  ref,
}: {
  d: VisaoGeralPayload;
  grupo: Atencao;
  aoTrocar: (a: Atencao) => void;
  ref: React.Ref<HTMLElement>;
}) {
  const t = useT();
  const f = useFormato();
  const parametros = useParametros();
  const [todas, setTodas] = useState(false);
  const { data, isError, refetch } = usePainel<Lista<Oportunidade>>("oportunidades", {
    ...parametros,
    tipo: grupo,
    limite: todas ? undefined : "5",
  });
  const chips: [Atencao, string, number][] = [
    ["parados", t("Sem avanço há 7+ dias"), d.carteira.parados],
    ["sem_dono", t("Sem responsável"), d.carteira.sem_dono],
  ];
  return (
    <section ref={ref} className="panel attention">
      <Cabecalho
        titulo={t("Oportunidades que precisam de atenção")}
        texto={t("Organize os próximos contatos a partir da situação atual.")}
      >
        <Agora />
      </Cabecalho>
      <div className="table-tools">
        <div className="attention-tabs" style={{ margin: 0 }}>
          {chips.map(([chave, rotulo, n]) => (
            <button
              key={chave}
              type="button"
              className="chip"
              aria-pressed={chave === grupo}
              onClick={() => aoTrocar(chave)}
            >
              {rotulo} <span className="chip-count">{f.numero(n)}</span>
            </button>
          ))}
        </div>
      </div>
      {data ? (
        <TabelaDeOportunidades lista={data} atencao />
      ) : (
        <Espera erro={isError} tentar={refetch} />
      )}
      <div className="panel-footer">
        <span>
          {data ? `${f.numero(data.linhas.length)} ${t("de")} ${f.numero(data.total)}` : "—"}{" "}
          {t("oportunidades · independente do período")}
        </span>
        {data && data.total > 5 ? (
          <Botao className="text-btn compact" onClick={() => setTodas(!todas)}>
            {todas ? t("Mostrar menos") : t("Ver todas")}
          </Botao>
        ) : null}
      </div>
    </section>
  );
}
