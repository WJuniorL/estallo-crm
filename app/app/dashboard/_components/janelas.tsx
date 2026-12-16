"use client";

/** As janelas do dashboard: listas por trás dos números, fichas, período e critérios. */
import * as Dialogo from "@radix-ui/react-dialog";
import { type ReactNode, useState } from "react";

import { useT } from "@/hooks/i18n/useT";
import {
  type Aba,
  type Celula,
  type Conversa,
  contarDias,
  type Credito,
  type Lista,
  type Oportunidade,
  PERIODO_MAXIMO_DIAS,
  type Ponto,
  type TipoDeConversa,
  type TipoDeOportunidade,
} from "@/lib/metrics/dashboard";
import { rotuloDoMotivoDePerda } from "@/lib/schemas/leads";

import { NOME_DA_ABA, type Parametros, useDashboard, useFormato, useParametros } from "./contexto";
import { Icone, type NomeDoIcone } from "./icones";
import {
  baixarCsv,
  Botao,
  buscar,
  Espera,
  Linha,
  Pessoa,
  type Rota,
  Tabela,
  usePainel,
  Vazio,
} from "./pecas";

export function Janela({
  titulo,
  subtitulo,
  registro,
  larga = false,
  rodape,
  children,
}: {
  titulo: string;
  subtitulo: string;
  registro?: string;
  larga?: boolean;
  rodape?: ReactNode;
  children: ReactNode;
}) {
  const t = useT();
  const { abrir } = useDashboard();
  return (
    <Dialogo.Root open onOpenChange={(v) => (v ? undefined : abrir(null))}>
      <Dialogo.Portal>
        <div className="dash3">
          <Dialogo.Overlay className="modal-backdrop">
            <Dialogo.Content className={`modal ${larga ? "" : "narrow"}`}>
              <div className="modal-header">
                <div>
                  <Dialogo.Title>{titulo}</Dialogo.Title>
                  <Dialogo.Description>
                    {subtitulo}
                    {registro ? (
                      <>
                        {" · "}
                        <code className="record-id">{registro}</code>
                      </>
                    ) : null}
                  </Dialogo.Description>
                </div>
                <Dialogo.Close asChild>
                  <Botao className="icon-btn ghost" icone="x" aria-label={t("Fechar janela")} />
                </Dialogo.Close>
              </div>
              <div className="modal-body">{children}</div>
              <div
                className="modal-footer"
                style={rodape ? undefined : { justifyContent: "flex-end" }}
              >
                {rodape ?? (
                  <Dialogo.Close asChild>
                    <Botao>{t("Fechar")}</Botao>
                  </Dialogo.Close>
                )}
              </div>
            </Dialogo.Content>
          </Dialogo.Overlay>
        </div>
      </Dialogo.Portal>
    </Dialogo.Root>
  );
}

// ---------------------------------------------------------------- fichas

interface Evento {
  icone: NomeDoIcone;
  rotulo: string;
  quando: string | null;
  extra?: string;
}

/** A ficha de um negócio ou de uma conversa, com a porta para a tela de verdade. */
function Ficha({
  titulo,
  subtitulo,
  registro,
  itens,
  eventos,
  href,
  abrirNoCrm,
}: {
  titulo: string;
  subtitulo: string;
  registro: string;
  itens: [string, ReactNode][];
  eventos: Evento[];
  href: string;
  abrirNoCrm: string;
}) {
  const f = useFormato();
  return (
    <Janela titulo={titulo} subtitulo={subtitulo} registro={registro}>
      <div className="detail-grid">
        {itens.map(([rotulo, valor]) => (
          <div key={rotulo} className="detail-item">
            <label>{rotulo}</label>
            <div>{valor}</div>
          </div>
        ))}
      </div>
      <div style={{ marginTop: 24 }}>
        {eventos
          .flatMap((e) => (e.quando ? [{ ...e, quando: e.quando }] : []))
          .sort((a, b) => Date.parse(a.quando) - Date.parse(b.quando))
          .map((e) => (
            <div key={e.rotulo} className="detail-event">
              <Icone nome={e.icone} />
              <div>
                {e.rotulo}
                <div className="table-cell-sub">
                  {f.quando(e.quando)}
                  {e.extra ? ` · ${e.extra}` : ""}
                </div>
              </div>
            </div>
          ))}
      </div>
      <p className="detail-notice">
        {/* Outra aba: o dashboard fica onde está, com o período e os filtros escolhidos. */}
        <a href={href} target="_blank" rel="noopener">
          {abrirNoCrm}
        </a>
      </p>
    </Janela>
  );
}

const STATUS = {
  open: ["Em aberto", "blue"],
  won: ["Ganho", "green"],
  lost: ["Perdido", "rose"],
} as const;
const SITUACAO = {
  waiting: ["Aguardando", "amber"],
  active: ["Em atendimento", "blue"],
  closed: ["Encerrada", "green"],
  ai: ["Com a IA", ""],
} as const;

function Selo({ de }: { de: readonly [string, string] }) {
  const t = useT();
  return <span className={`status-badge ${de[1]}`}>{t(de[0])}</span>;
}

const diasNaEtapa = (l: Oportunidade) =>
  Math.max(0, Math.floor((Date.now() - Date.parse(l.na_etapa_desde)) / 86_400_000));
const minutosEntre = (de: string | null, ate: string | null) =>
  de && ate ? Math.max(0, (Date.parse(ate) - Date.parse(de)) / 60_000) : null;
const espera = (c: Conversa) => minutosEntre(c.espera_desde, new Date().toISOString());

type Nomes = Record<string, string | null>;

function Dono({ l, nomes }: { l: Oportunidade; nomes: Nomes }) {
  return l.owner_agent_id ? (
    <Pessoa id={l.owner_agent_id} nome={l.agente_nome} />
  ) : (
    <Pessoa id={l.owner_user_id} nome={nomes[l.owner_user_id ?? ""]} />
  );
}

function FichaDaOportunidade({ l, nomes }: { l: Oportunidade; nomes: Nomes }) {
  const t = useT();
  const f = useFormato();
  return (
    <Ficha
      titulo={l.nome}
      subtitulo={t("Detalhes da oportunidade")}
      registro={l.id}
      itens={[
        [t("Valor da oportunidade"), f.dinheiro(l.valor, l.moeda ?? "BRL")],
        [t("Status"), <Selo key="s" de={STATUS[l.status]} />],
        [t("Etapa"), l.etapa ?? "—"],
        [t("Responsável"), <Dono key="d" l={l} nomes={nomes} />],
        [t("Origem"), f.origem(l.origem)],
        [t("Funil"), l.funil ?? "—"],
      ]}
      eventos={[
        { icone: "plus", rotulo: t("Oportunidade criada"), quando: l.criado_em },
        {
          icone: "columns",
          rotulo: `${t("Entrada em")} ${l.etapa ?? "—"}`,
          quando: l.na_etapa_desde,
          extra:
            l.status === "open"
              ? `${f.numero(diasNaEtapa(l))} ${t("dias nesta etapa")}`
              : undefined,
        },
        {
          icone: "check",
          rotulo: l.status === "won" ? t("Negócio ganho") : t("Negócio perdido"),
          quando: l.fechado_em,
          extra: l.motivo ? t(rotuloDoMotivoDePerda(l.motivo)) : undefined,
        },
      ]}
      href={`/app/leads/${l.id}`}
      abrirNoCrm={t("Abrir a oportunidade no funil")}
    />
  );
}

function FichaDaConversa({ c, nomes }: { c: Conversa; nomes: Nomes }) {
  const t = useT();
  const f = useFormato();
  return (
    <Ficha
      titulo={c.contato ?? t("Contato sem nome")}
      subtitulo={t("Detalhes da conversa")}
      registro={c.conversation_id}
      itens={[
        [t("Canal"), f.origem(c.canal)],
        [t("Situação atual"), c.situacao ? <Selo de={SITUACAO[c.situacao]} /> : "—"],
        [
          t("Responsável"),
          <Pessoa key="p" id={c.responsavel_user_id} nome={nomes[c.responsavel_user_id ?? ""]} />,
        ],
        [t("Agente de IA"), c.agente_nome ?? t("Sem agente")],
      ]}
      eventos={[
        { icone: "chat", rotulo: t("Conversa iniciada"), quando: c.iniciado_em },
        { icone: "bot", rotulo: t("Primeira resposta da IA"), quando: c.primeira_ia_em },
        {
          icone: "users",
          rotulo: t("Transferência para atendimento humano"),
          quando: c.transferida_em,
        },
        { icone: "inbox", rotulo: t("Entrada na fila humana"), quando: c.fila_em },
        { icone: "chat", rotulo: t("Primeira resposta humana"), quando: c.primeira_resposta_em },
        { icone: "check", rotulo: t("Conversa encerrada"), quando: c.encerrada_em },
      ]}
      href={`/app/inbox/${c.conversation_id}`}
      abrirNoCrm={t("Abrir a conversa no atendimento")}
    />
  );
}

// ---------------------------------------------------------------- tabelas

export function TabelaDeOportunidades({
  lista,
  atencao = false,
}: {
  lista: Lista<Oportunidade>;
  atencao?: boolean;
}) {
  const t = useT();
  const f = useFormato();
  const { abrir } = useDashboard();
  if (lista.linhas.length === 0) {
    return (
      <Vazio
        titulo={t("Nenhuma oportunidade neste recorte")}
        texto={t("Ajuste os filtros para visualizar outros registros.")}
      />
    );
  }
  return (
    <Tabela
      colunas={[
        t("Oportunidade"),
        t("Etapa"),
        t("Responsável"),
        t("Valor"),
        atencao ? t("Na etapa") : t("Status"),
      ]}
      numericas={3}
    >
      {lista.linhas.map((l) => (
        <Linha key={l.id} aoAbrir={() => abrir(<FichaDaOportunidade l={l} nomes={lista.nomes} />)}>
          <td>
            <strong>{l.nome}</strong>
            <div className="table-cell-sub">{f.origem(l.origem)}</div>
          </td>
          <td>{l.etapa ?? "—"}</td>
          <td>
            <Dono l={l} nomes={lista.nomes} />
          </td>
          <td className="numeric">{f.dinheiro(l.valor, l.moeda ?? "BRL")}</td>
          <td className="numeric">
            {atencao ? (
              <span className="age-badge">
                <Icone nome="clock" />
                {f.numero(diasNaEtapa(l))} {diasNaEtapa(l) === 1 ? t("dia") : t("dias")}
              </span>
            ) : (
              <Selo de={STATUS[l.status]} />
            )}
          </td>
        </Linha>
      ))}
    </Tabela>
  );
}

type Modo = "resposta" | "fila" | "transferencia";

export function TabelaDeConversas({ lista, modo }: { lista: Lista<Conversa>; modo: Modo }) {
  const t = useT();
  const f = useFormato();
  const { abrir } = useDashboard();
  if (lista.linhas.length === 0) {
    return (
      <Vazio
        titulo={t("Nenhuma conversa neste recorte")}
        texto={t("Não há conversas correspondentes aos filtros selecionados.")}
      />
    );
  }
  const passou = modo === "transferencia";
  const ultima = {
    resposta: t("Primeira resposta"),
    fila: t("Espera atual"),
    transferencia: t("Transferência"),
  };
  const responsavel = (c: Conversa) => (
    <Pessoa id={c.responsavel_user_id} nome={lista.nomes[c.responsavel_user_id ?? ""]} />
  );
  const medida = (c: Conversa) => {
    if (modo === "fila") {
      return (
        <span className="age-badge">
          <Icone nome="clock" />
          {f.tempo(espera(c))}
        </span>
      );
    }
    if (passou) return c.transferida_em ? f.quando(c.transferida_em) : "—";
    const minutos = minutosEntre(c.fila_em, c.primeira_resposta_em);
    return minutos === null ? "—" : f.tempo(minutos);
  };
  return (
    <Tabela
      colunas={[
        t("Conversa"),
        passou ? t("Agente de origem") : t("Responsável"),
        t("Canal"),
        passou ? t("Encaminhada para") : t("Situação"),
        ultima[modo],
      ]}
      numericas={4}
    >
      {lista.linhas.map((c) => (
        <Linha
          key={c.conversation_id + c.iniciado_em}
          aoAbrir={() => abrir(<FichaDaConversa c={c} nomes={lista.nomes} />)}
        >
          <td>
            <strong>{c.contato ?? t("Contato sem nome")}</strong>
            <div className="table-cell-sub record-id">{c.conversation_id.slice(0, 8)}</div>
          </td>
          <td>{passou ? (c.agente_nome ?? t("Sem agente")) : responsavel(c)}</td>
          <td>{f.origem(c.canal)}</td>
          <td>{passou ? responsavel(c) : c.situacao ? <Selo de={SITUACAO[c.situacao]} /> : "—"}</td>
          <td className="numeric">{medida(c)}</td>
        </Linha>
      ))}
    </Tabela>
  );
}

// ---------------------------------------------------------------- listas

/** Mostra as primeiras 500 linhas e exporta até 5 mil. */
function JanelaDeLista<T>({
  rota,
  parametros,
  titulo,
  subtitulo,
  rodape,
  exportarRotulo,
  tabela,
  csv,
}: {
  rota: Rota;
  parametros: Parametros;
  titulo: string;
  subtitulo?: string;
  rodape: (total: string) => string;
  exportarRotulo: string;
  tabela: (lista: Lista<T>) => ReactNode;
  csv: (lista: Lista<T>) => Celula[][];
}) {
  const t = useT();
  const f = useFormato();
  const { de, ate, avisar } = useDashboard();
  const { data, isError, refetch } = usePainel<Lista<T>>(rota, parametros);
  const [exportando, setExportando] = useState(false);
  const exportar = async () => {
    setExportando(true);
    try {
      const tudo = await buscar<Lista<T>>(rota, { ...parametros, limite: "5000" });
      baixarCsv(titulo, csv(tudo));
      if (tudo.total > tudo.linhas.length) avisar(t("O arquivo traz as primeiras 5.000 linhas."));
    } catch {
      avisar(t("Não foi possível exportar. Tente novamente."));
    } finally {
      setExportando(false);
    }
  };
  return (
    <Janela
      larga
      titulo={titulo}
      subtitulo={subtitulo ?? f.intervalo(de, ate)}
      rodape={
        <>
          <span>
            {data ? rodape(f.numero(data.total)) : "—"}
            {data && data.total > data.linhas.length
              ? ` · ${t("mostrando as primeiras")} ${f.numero(data.linhas.length)}`
              : ""}
          </span>
          <Botao
            className="compact"
            icone="download"
            disabled={!data?.total || exportando}
            onClick={exportar}
          >
            {exportarRotulo}
          </Botao>
        </>
      }
    >
      {data ? tabela(data) : <Espera erro={isError} tentar={refetch} />}
    </Janela>
  );
}

export function ListaDeOportunidades({
  tipo,
  chave,
  titulo,
  subtitulo,
}: {
  tipo: TipoDeOportunidade;
  chave?: string;
  titulo: string;
  subtitulo?: string;
}) {
  const t = useT();
  const f = useFormato();
  const parametros = useParametros();
  return (
    <JanelaDeLista<Oportunidade>
      rota="oportunidades"
      parametros={{ ...parametros, tipo, chave }}
      titulo={titulo}
      subtitulo={subtitulo}
      rodape={(total) => `${total} ${total === "1" ? t("oportunidade") : t("oportunidades")}`}
      exportarRotulo={t("Exportar lista")}
      tabela={(lista) => <TabelaDeOportunidades lista={lista} />}
      csv={({ linhas, nomes }) => [
        [
          "ID",
          "Nome",
          "Origem",
          "Funil",
          "Responsável",
          "Etapa",
          "Status",
          "Valor",
          "Moeda",
          "Criado em",
          "Encerrado em",
        ].map(t),
        ...linhas.map((l) => [
          l.id,
          l.nome,
          f.origem(l.origem),
          l.funil,
          l.agente_nome ??
            (l.owner_user_id ? (nomes[l.owner_user_id] ?? null) : t("Sem responsável")),
          l.etapa,
          t(STATUS[l.status][0]),
          l.valor / 100,
          l.moeda,
          f.quando(l.criado_em),
          l.fechado_em ? f.quando(l.fechado_em) : null,
        ]),
      ]}
    />
  );
}

export function ListaDeConversas({
  tipo,
  chave,
  titulo,
  subtitulo,
  agente,
}: {
  tipo: TipoDeConversa;
  chave?: string;
  titulo: string;
  subtitulo?: string;
  agente?: string;
}) {
  const t = useT();
  const f = useFormato();
  const parametros = useParametros();
  const modo: Modo =
    tipo === "transferidas"
      ? "transferencia"
      : tipo === "fila" || tipo === "faixa"
        ? "fila"
        : "resposta";
  const quando = (iso: string | null) => (iso ? f.quando(iso) : null);
  return (
    <JanelaDeLista<Conversa>
      rota="conversas"
      parametros={{ ...parametros, ...(agente ? { agente } : {}), tipo, chave }}
      titulo={titulo}
      subtitulo={subtitulo}
      rodape={(total) => `${total} ${total === "1" ? t("conversa") : t("conversas")}`}
      exportarRotulo={t("Exportar lista")}
      tabela={(lista) => <TabelaDeConversas lista={lista} modo={modo} />}
      csv={({ linhas, nomes }) => [
        [
          "ID",
          "Contato",
          "Canal",
          "Responsável",
          "Agente",
          "Status",
          "Transferência",
          "Entrada na fila",
          "Primeira resposta humana",
          "Encerramento",
        ].map(t),
        ...linhas.map((c) => [
          c.conversation_id,
          c.contato,
          f.origem(c.canal),
          c.responsavel_user_id ? (nomes[c.responsavel_user_id] ?? null) : t("Sem responsável"),
          c.agente_nome,
          c.situacao ? t(SITUACAO[c.situacao][0]) : null,
          quando(c.transferida_em),
          quando(c.fila_em),
          quando(c.primeira_resposta_em),
          quando(c.encerrada_em),
        ]),
      ]}
    />
  );
}

export function ListaDeCreditos({ total }: { total: number }) {
  const t = useT();
  const f = useFormato();
  const parametros = useParametros();
  return (
    <JanelaDeLista<Credito>
      rota="creditos"
      parametros={parametros}
      titulo={t("Créditos utilizados pelos agentes")}
      rodape={(debitos) =>
        `${t("Total")}: ${f.numero(total)} ${t("créditos")} · ${debitos} ${t("débitos")}`
      }
      exportarRotulo={t("Exportar consumo")}
      tabela={({ linhas }) =>
        linhas.length === 0 ? (
          <Vazio
            titulo={t("Nenhum consumo registrado")}
            texto={t("Não há créditos utilizados neste recorte.")}
          />
        ) : (
          <Tabela colunas={[t("Data"), t("Conversa"), t("Agente"), t("Créditos")]} numericas={3}>
            {linhas.map((c, i) => (
              <tr key={i}>
                <td>{f.quando(c.em)}</td>
                <td className="record-id">
                  {c.conversation_id ? (
                    <a href={`/app/inbox/${c.conversation_id}`} target="_blank" rel="noopener">
                      {c.conversation_id.slice(0, 8)}
                    </a>
                  ) : (
                    "—"
                  )}
                </td>
                <td>{c.agente_nome ?? "—"}</td>
                <td className="numeric">{f.numero(c.creditos)}</td>
              </tr>
            ))}
          </Tabela>
        )
      }
      csv={({ linhas }) => [
        ["Data", "Conversa", "Agente", "Créditos"].map(t),
        ...linhas.map((c) => [f.quando(c.em), c.conversation_id, c.agente_nome, c.creditos]),
      ]}
    />
  );
}

/** "Ver dados": a tabela do gráfico. */
export function DadosDoGrafico({
  pontos,
  segunda,
  rotulos,
  valor,
  comparacao,
}: {
  pontos: Ponto[];
  segunda: Ponto[] | null;
  rotulos: [string, string];
  valor: (n: number) => string;
  comparacao: boolean;
}) {
  const t = useT();
  const f = useFormato();
  const { de, ate } = useDashboard();
  const colunas = [t("Data"), rotulos[0], ...(segunda ? [rotulos[1]] : [])];
  const linhas = pontos.map((p, i) => [
    f.dia(p.dia),
    valor(p.valor),
    ...(segunda ? [valor(segunda[i]?.valor ?? 0)] : []),
  ]);
  return (
    <Janela
      titulo={t("Dados da evolução")}
      subtitulo={f.intervalo(de, ate)}
      rodape={
        <Botao
          className="compact"
          icone="download"
          onClick={() => baixarCsv(t("Evolução"), [colunas, ...linhas])}
        >
          {t("Exportar dados")}
        </Botao>
      }
    >
      <Tabela colunas={colunas} numericas={colunas.length}>
        {linhas.map((l) => (
          <tr key={l[0]}>
            {l.map((c, i) => (
              <td key={i} className={i ? "numeric" : undefined}>
                {c}
              </td>
            ))}
          </tr>
        ))}
      </Tabela>
      {segunda && comparacao ? (
        <p className="scope-caption">
          {t("A coluna anterior corresponde ao dia de mesma posição no intervalo de comparação.")}
        </p>
      ) : null}
    </Janela>
  );
}

// ---------------------------------------------------------------- período e critérios

export function PeriodoPersonalizado({
  aoAplicar,
}: {
  aoAplicar: (de: string, ate: string) => void;
}) {
  const t = useT();
  const { de, ate, hoje, abrir } = useDashboard();
  const [erro, setErro] = useState("");
  return (
    <Janela
      titulo={t("Escolher período")}
      subtitulo={t("Selecione as datas para os resultados do dashboard.")}
    >
      <form
        // A validação é a nossa, com a frase na tela: a do navegador muda de idioma e de lugar.
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          const dados = new FormData(e.currentTarget);
          const [inicio, fim] = [String(dados.get("de")), String(dados.get("ate"))];
          if (
            !inicio ||
            !fim ||
            inicio > fim ||
            fim > hoje ||
            contarDias(inicio, fim) > PERIODO_MAXIMO_DIAS
          ) {
            setErro(t("Informe um intervalo válido de até 366 dias, sem datas futuras."));
            return;
          }
          aoAplicar(inicio, fim);
          abrir(null);
        }}
      >
        <div className="date-inputs">
          <div>
            <label htmlFor="dash3-de">{t("Data inicial")}</label>
            <input id="dash3-de" name="de" type="date" defaultValue={de} max={hoje} required />
          </div>
          <div>
            <label htmlFor="dash3-ate">{t("Data final")}</label>
            <input id="dash3-ate" name="ate" type="date" defaultValue={ate} max={hoje} required />
          </div>
        </div>
        <p className="scope-caption">
          {t("A comparação usa um intervalo anterior de igual duração.")}
        </p>
        <p role="alert" style={{ color: "var(--d-rose)", fontSize: ".9375rem", marginTop: 12 }}>
          {erro}
        </p>
        <Botao type="submit" className="primary" style={{ marginTop: 20 }}>
          {t("Aplicar período")}
        </Botao>
      </form>
    </Janela>
  );
}

const criterios = (t: ReturnType<typeof useT>): Record<Aba, [string, string, string?][]> => ({
  geral: [
    [
      t("Valor vendido"),
      t(
        "Soma dos valores dos negócios marcados como ganhos pela data de fechamento no período. Não representa recebimentos financeiros.",
      ),
      t("Σ valor dos negócios ganhos no período"),
    ],
    [
      t("Novos leads"),
      t(
        "Oportunidades distintas criadas no período. Um negócio que mudou de etapa não se torna um novo lead.",
      ),
      t("Contagem por data de criação"),
    ],
    [
      t("Taxa de ganho"),
      t(
        "Participação dos negócios ganhos entre todos os negócios encerrados no período. Sem encerramentos, o indicador fica “Sem base”.",
      ),
      t("Ganhos ÷ (ganhos + perdidos) × 100"),
    ],
    [
      t("Ticket médio"),
      t("Média do valor dos negócios ganhos no período."),
      t("Valor vendido ÷ quantidade de ganhos"),
    ],
    [
      t("Ciclo mediano"),
      t("Mediana do tempo corrido entre a criação e o ganho dos negócios fechados no período."),
      t("Mediana de data do ganho − data de criação"),
    ],
    [
      t("Carteira e oportunidades que exigem atenção"),
      t(
        "Mostram os negócios abertos agora, independentemente do período. Os filtros de funil, responsável e origem continuam sendo respeitados. “7+ dias” é um recorte operacional de tempo na etapa, não uma previsão de perda.",
      ),
    ],
  ],
  ia: [
    [
      t("Conversas com IA"),
      t(
        "Conversas distintas cuja primeira mensagem de IA foi efetivamente enviada no período. Cada conversa é contada uma vez. Chamadas sem mensagem entregue não entram.",
      ),
    ],
    [
      t("Encerradas sem humano"),
      t(
        "Entre as conversas encerradas no período que tiveram IA, quantas não tiveram transferência nem participação humana. Não é uma avaliação de qualidade ou satisfação.",
      ),
      t("Encerradas com IA e sem humano ÷ todas as encerradas com IA × 100"),
    ],
    [
      t("Transferidas à equipe"),
      t(
        "Conversas distintas com evento de transferência da IA para atendimento humano dentro do período. Atribuir um responsável, isoladamente, não conta como transferência.",
      ),
    ],
    [
      t("Créditos utilizados"),
      t(
        "Soma dos débitos de créditos dos agentes conversacionais no período. A base inclui apenas esses agentes; Otis e automações têm bases próprias e ficam fora.",
      ),
      t("Σ créditos debitados no período"),
    ],
    [
      t("Desempenho por agente"),
      t(
        "Aplica a mesma definição de cada indicador ao agente correspondente. Conversas, encerramentos, transferências e créditos usam suas respectivas datas de evento.",
      ),
    ],
  ],
  atendimento: [
    [
      t("Entradas no atendimento"),
      t(
        "Conversas que entraram na fila humana no período, seja diretamente ou por transferência da IA. Conversa encerrada que volta a ser aberta inicia um novo atendimento.",
      ),
    ],
    [
      t("Primeira resposta humana"),
      t(
        "Mediana do tempo corrido entre a entrada na fila humana e a primeira resposta humana. A base usa entradas no período que já receberam resposta. As ainda não respondidas aparecem na fila atual.",
      ),
      t("Mediana de primeira resposta humana − entrada na fila"),
    ],
    [
      t("Atendimentos encerrados"),
      t("Conversas com participação humana encerradas no período, pela data de encerramento."),
    ],
    [
      t("Tempo até encerrar"),
      t(
        "Mediana do tempo corrido entre entrada na fila humana e encerramento, para as conversas encerradas no período.",
      ),
      t("Mediana de encerramento − entrada na fila humana"),
    ],
    [
      t("Fila e carga atual"),
      t(
        "Mostram conversas atualmente aguardando ou em atendimento. Ignoram o período e respeitam canal e responsável. As faixas da fila são recortes de espera, não metas de SLA.",
      ),
    ],
    [
      t("Visão da equipe"),
      t(
        "Carga atual, encerramentos do período e mediana de primeira resposta para cada responsável. Não é um ranking de qualidade.",
      ),
    ],
  ],
});

export function Criterios({ aba }: { aba: Aba }) {
  const t = useT();
  const f = useFormato();
  return (
    <Janela
      titulo={t("Como os indicadores são calculados")}
      subtitulo={`${t(NOME_DA_ABA[aba])} · ${t("critérios de leitura")}`}
    >
      <dl className="definition-list">
        {criterios(t)[aba].map(([termo, texto, formula]) => (
          <div key={termo} className="definition">
            <dt>{termo}</dt>
            <dd>
              {texto}
              {formula ? <div className="formula">{formula}</div> : null}
            </dd>
          </div>
        ))}
        <div className="definition">
          <dt>{t("Comparação e filtros")}</dt>
          <dd>
            {t(
              "O intervalo anterior tem a mesma duração. Quando o período termina hoje, a comparação é recortada no mesmo horário. Sem histórico completo, ela fica indisponível. Comparações de taxas usam pontos percentuais; volumes e valores usam variação percentual. Sem base anterior, não é criado um percentual. Os tempos são corridos, sem aplicar horário comercial.",
            )}{" "}
            {t("Fuso de referência")}: {f.fuso}.
          </dd>
        </div>
        <div className="definition">
          <dt>{t("Sobre os dados")}</dt>
          <dd>
            {aba === "geral"
              ? t(
                  "Cada pessoa vê os negócios que já pode ver no funil. Valores em moedas diferentes não são somados, e a transferência entre funis não conta como perda.",
                )
              : t(
                  "Conversas, entradas e encerramentos usam o registro de atendimentos, que começou quando esta tela foi ativada. Atendimentos anteriores não são estimados. Grupos, conversas com o Otis e contatos pessoais ficam fora.",
                )}
          </dd>
        </div>
      </dl>
    </Janela>
  );
}
