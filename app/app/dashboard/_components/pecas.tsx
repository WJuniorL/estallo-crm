"use client";

/**
 * As peças comuns das três abas. Marcação, classes e textos são os do modelo
 * aprovado (o CSS está em `dashboard.css`); o comportamento de menu — foco, Esc,
 * clique fora, posição — é do Radix, que o CRM já usa.
 */
import * as Menu from "@radix-ui/react-popover";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { type ReactNode, useId, useMemo, useRef, useState } from "react";

import { useFotoDaPessoa } from "@/hooks/team/useFotoDaPessoa";
import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";
import {
  type Celula,
  type Diferenca,
  montarCsv,
  nomeDeArquivo,
  relevancia,
} from "@/lib/metrics/dashboard";

import { type Parametros, useFormato } from "./contexto";
import { Icone, type NomeDoIcone } from "./icones";

export function Botao({
  icone,
  className = "",
  children,
  ...resto
}: React.ComponentPropsWithRef<"button"> & { icone?: NomeDoIcone }) {
  return (
    <button type="button" className={`btn ${className}`} {...resto}>
      {icone ? <Icone nome={icone} /> : null}
      {children}
    </button>
  );
}

// ---------------------------------------------------------------- indicadores

const SEM_VARIACAO = {
  sem_comparacao: "Sem comparação",
  sem_base: "Sem base anterior",
  sem_variacao: "Sem variação",
};

export function Variacao({ d, pontos = false }: { d: Diferenca; pontos?: boolean }) {
  const t = useT();
  const f = useFormato();
  if (d.tipo !== "variou") return <span className="delta neutral">{t(SEM_VARIACAO[d.tipo])}</span>;
  return (
    <span className={`delta ${d.melhorou ? "" : "negative"}`}>
      <Icone nome={d.valor >= 0 ? "uptrend" : "downtrend"} />
      {d.valor >= 0 ? "+" : "−"}
      {f.numero(Math.abs(d.valor), 1)}
      {pontos ? " p.p." : "%"}
    </span>
  );
}

export function Indicador({
  rotulo,
  valor,
  icone,
  contexto,
  variacao,
  aoAbrir,
}: {
  rotulo: string;
  valor: string;
  icone: NomeDoIcone;
  contexto: string;
  variacao?: ReactNode;
  aoAbrir: () => void;
}) {
  return (
    <button type="button" className="metric" onClick={aoAbrir}>
      <div className="metric-label">
        <span>{rotulo}</span>
        <Icone nome={icone} />
      </div>
      <div className="metric-value">
        <span className="metric-full">{valor}</span>
      </div>
      <div className="metric-foot">
        {variacao}
        <span>{contexto}</span>
      </div>
    </button>
  );
}

// ---------------------------------------------------------------- painéis e tabelas

export function Cabecalho({
  titulo,
  texto,
  children,
}: {
  titulo: string;
  texto: string;
  children?: ReactNode;
}) {
  return (
    <div className="panel-header">
      <div>
        <h2>{titulo}</h2>
        <p>{texto}</p>
      </div>
      {children}
    </div>
  );
}

export function Agora() {
  const t = useT();
  return <span className="snapshot-pill">{t("Agora")}</span>;
}

export function Alternador<T extends string>({
  rotulo,
  valor,
  opcoes,
  aoMudar,
}: {
  rotulo: string;
  valor: T;
  opcoes: readonly (readonly [T, string])[];
  aoMudar: (v: T) => void;
}) {
  return (
    <div className="segment" role="group" aria-label={rotulo}>
      {opcoes.map(([v, texto]) => (
        <button key={v} type="button" aria-pressed={v === valor} onClick={() => aoMudar(v)}>
          {texto}
        </button>
      ))}
    </div>
  );
}

export function Vazio({
  titulo,
  texto,
  children,
}: {
  titulo: string;
  texto: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <Icone nome="search" />
      <h3>{titulo}</h3>
      <p>{texto}</p>
      {children}
    </div>
  );
}

/** O que aparece no lugar do conteúdo enquanto não há resposta. */
export function Espera({ erro, tentar }: { erro: boolean; tentar: () => void }) {
  const t = useT();
  if (erro) {
    return (
      <Vazio
        titulo={t("Não foi possível carregar os dados")}
        texto={t("Verifique a conexão e tente novamente.")}
      >
        <Botao className="compact ghost" onClick={tentar}>
          {t("Tentar novamente")}
        </Botao>
      </Vazio>
    );
  }
  return (
    <div role="status" aria-busy="true">
      <Vazio
        titulo={t("Carregando os dados")}
        texto={t("Os indicadores estão sendo calculados.")}
      />
    </div>
  );
}

const iniciais = (nome: string) =>
  nome
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p.charAt(0).toUpperCase())
    .join("");

/** A cor é da pessoa, não da posição na lista: a mesma em todas as tabelas. */
const trilha = (id: string) => [...id].reduce((s, c) => s + c.charCodeAt(0), 0) % 3;

export function Pessoa({ id, nome }: { id: string | null; nome?: string | null }) {
  const t = useT();
  const foto = useFotoDaPessoa(id);
  const texto = id ? (nome ?? t("Pessoa sem nome")) : t("Sem responsável");
  return (
    <div className="person">
      <span className={`avatar a${id ? trilha(id) : 0}`}>
        {foto ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={foto} alt="" />
        ) : id ? (
          iniciais(texto)
        ) : (
          "—"
        )}
      </span>
      <span>{texto}</span>
    </div>
  );
}

export function Linha({ aoAbrir, children }: { aoAbrir: () => void; children: ReactNode }) {
  return (
    <tr
      className="clickable"
      tabIndex={0}
      onClick={aoAbrir}
      onKeyDown={(e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        aoAbrir();
      }}
    >
      {children}
    </tr>
  );
}

/** Da coluna `numericas` em diante, alinhadas à direita. */
export function Tabela({
  colunas,
  numericas,
  topo = 0,
  children,
}: {
  colunas: string[];
  numericas: number;
  topo?: number;
  children: ReactNode;
}) {
  return (
    <div className="table-scroll" style={topo ? { marginTop: topo } : undefined}>
      <table className="data-table">
        <thead>
          <tr>
            {colunas.map((c, i) => (
              <th key={c} className={i >= numericas ? "numeric" : undefined}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------- menu com busca

export interface Opcao {
  valor: string;
  rotulo: string;
}

export function Seletor({
  rotulo,
  opcoes,
  valor,
  aoMudar,
  rodape,
  children,
  ...gatilho
}: {
  rotulo: string;
  opcoes: Opcao[];
  valor: string;
  aoMudar: (v: string) => void;
  rodape?: string;
  children: ReactNode;
  icone?: NomeDoIcone;
  className?: string;
}) {
  const t = useT();
  const id = useId();
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState("");
  const [marcada, setMarcada] = useState(0);
  const lista = useRef<HTMLDivElement>(null);
  const achadas = useMemo(
    () =>
      opcoes
        .map((o) => ({ ...o, nota: relevancia(o.rotulo, busca) }))
        .filter((o) => o.nota > 0)
        .sort((a, b) => b.nota - a.nota),
    [opcoes, busca],
  );
  const marcar = (i: number) => {
    const n = Math.max(0, Math.min(i, achadas.length - 1));
    setMarcada(n);
    lista.current?.children[n]?.scrollIntoView({ block: "nearest" });
  };
  const escolher = (o: Opcao | undefined) => {
    if (!o) return;
    setAberto(false);
    aoMudar(o.valor);
  };
  const teclar = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") marcar(marcada + 1);
    else if (e.key === "ArrowUp") marcar(marcada - 1);
    else if (e.key === "Home" && !busca) marcar(0);
    else if (e.key === "End" && !busca) marcar(achadas.length - 1);
    else if (e.key === "Enter") escolher(achadas[marcada]);
    else return;
    e.preventDefault();
  };
  return (
    <Menu.Root
      open={aberto}
      onOpenChange={(v) => {
        setAberto(v);
        setBusca("");
        setMarcada(
          Math.max(
            0,
            opcoes.findIndex((o) => o.valor === valor),
          ),
        );
      }}
    >
      <Menu.Trigger asChild>
        <Botao {...gatilho} aria-haspopup="listbox">
          {children}
        </Botao>
      </Menu.Trigger>
      <Menu.Portal>
        <div className="dash3">
          <Menu.Content
            className="popover"
            align="start"
            sideOffset={6}
            collisionPadding={12}
            aria-label={rotulo}
            style={{ width: "max(var(--radix-popover-trigger-width), 270px)" }}
          >
            <div className="pop-search">
              <Icone nome="search" />
              <input
                type="text"
                role="combobox"
                placeholder={t("Buscar opções...")}
                autoComplete="off"
                spellCheck={false}
                aria-label={`${t("Buscar")}: ${rotulo}`}
                aria-controls={id}
                aria-autocomplete="list"
                aria-expanded
                aria-activedescendant={achadas.length ? `${id}-${marcada}` : undefined}
                value={busca}
                onChange={(e) => {
                  setBusca(e.target.value);
                  setMarcada(0);
                }}
                onKeyDown={teclar}
              />
            </div>
            <div ref={lista} className="pop-list" id={id} role="listbox" aria-label={rotulo}>
              {achadas.map((o, i) => (
                <div
                  key={o.valor}
                  id={`${id}-${i}`}
                  role="option"
                  aria-selected={o.valor === valor}
                  className={`pop-option ${i === marcada ? "highlight" : ""}`}
                  onPointerDown={(e) => e.preventDefault()}
                  onPointerMove={() => setMarcada(i)}
                  onClick={() => escolher(o)}
                >
                  <span>{o.rotulo}</span>
                  {o.valor === valor ? (
                    <span>
                      <Icone nome="check" />
                    </span>
                  ) : null}
                </div>
              ))}
              {achadas.length === 0 ? (
                <div className="pop-info" style={{ border: 0, padding: "14px 9px" }}>
                  {t("Nenhuma opção encontrada. Tente outro termo.")}
                </div>
              ) : null}
            </div>
            {rodape ? <div className="pop-info">{rodape}</div> : null}
          </Menu.Content>
        </div>
      </Menu.Portal>
    </Menu.Root>
  );
}

/** Um filtro da barra. `""` no valor das opções não serve de "todos": é a origem não informada. */
export const TODOS = "__todos__";

export function Filtro({
  rotulo,
  todos,
  icone,
  valor,
  opcoes,
  aoMudar,
}: {
  rotulo: string;
  todos: string;
  icone: NomeDoIcone;
  valor: string | undefined;
  opcoes: Opcao[];
  aoMudar: (v: string | undefined) => void;
}) {
  const atual = opcoes.find((o) => o.valor === valor);
  return (
    <Seletor
      rotulo={rotulo}
      className={`filter-button ${valor === undefined ? "" : "selected"}`}
      opcoes={[{ valor: TODOS, rotulo: todos }, ...opcoes]}
      valor={valor ?? TODOS}
      aoMudar={(v) => aoMudar(v === TODOS ? undefined : v)}
    >
      <span className="filter-label">
        <Icone nome={icone} />
        <span>{valor === undefined ? todos : (atual?.rotulo ?? "—")}</span>
      </span>
      <Icone nome="chevron" className="chevron" />
    </Seletor>
  );
}

// ---------------------------------------------------------------- dados e exportação

export type Rota =
  "visao-geral" | "oportunidades" | "ia" | "creditos" | "atendimento" | "conversas";

export async function buscar<T>(
  rota: Rota,
  parametros: Parametros,
  signal?: AbortSignal,
): Promise<T> {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(parametros)) if (v !== undefined) q.set(k, v);
  const r = await apiClient.get<{ data: T }>(`/api/v1/dashboard/${rota}?${q}`, {
    signal,
    timeoutMs: 30_000,
  });
  return r.data;
}

export function usePainel<T>(rota: Rota, parametros: Parametros, intervalo?: number) {
  return useQuery({
    queryKey: ["dashboard", rota, parametros],
    queryFn: ({ signal }) => buscar<T>(rota, parametros, signal),
    placeholderData: keepPreviousData,
    refetchInterval: intervalo,
  });
}

export function baixarCsv(titulo: string, linhas: readonly (readonly Celula[])[]): void {
  const url = URL.createObjectURL(
    new Blob([montarCsv(linhas)], { type: "text/csv;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = nomeDeArquivo(titulo);
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
