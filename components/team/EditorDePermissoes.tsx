"use client";

/**
 * O editor das permissões (spec 23), o mesmo para o departamento e para a pessoa.
 * No departamento, "Padrão" deixa o campo como o papel já dá hoje. Na pessoa, "Do departamento" herda; qualquer
 * outra escolha vira ajuste individual, marcado "Ajustado".
 */
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useT } from "@/hooks/i18n/useT";
import {
  COM_RESPONSAVEL,
  PISO_DA_ACAO,
  RECURSOS,
  type Acao,
  type Nivel,
  type NivelEfetivo,
  type Permissoes,
  type Recurso,
} from "@/lib/permissoes/efetiva";

export const ROTULO_DO_RECURSO: Record<Recurso, string> = {
  conversas: "Conversas",
  negocios: "Negócios (funis)",
  contatos: "Contatos",
  agentes: "Agentes de IA",
  automacoes: "Automações",
  relatorios: "Relatórios",
  configuracoes: "Configurações",
};

export const ROTULO_DO_NIVEL: Record<NivelEfetivo, string> = {
  nenhum: "Sem acesso",
  somente_meus: "Só os atribuídos a ela",
  meus: "Os dela e os sem responsável",
  departamento: "Os do departamento",
  todos: "Todos",
};

const HERDA = "__herda";

export interface ItemDaLista {
  id: string;
  rotulo: string;
}

interface Props {
  modo: "departamento" | "pessoa";
  valor: Permissoes;
  onChange: (p: Permissoes) => void;
  canais: ItemDaLista[];
  funis: ItemDaLista[];
  /** Pessoa: o que vale quando o campo herda (departamento + padrão), para mostrar ao lado de "Do departamento". */
  herdado?: {
    recursos: Record<Recurso, { visibilidade: NivelEfetivo; excluir: boolean; exportar: boolean }>;
    canais: string[];
    funis: string[];
  };
  desabilitado?: boolean;
}

export function EditorDePermissoes({ modo, valor, onChange, canais, funis, herdado, desabilitado }: Props) {
  const t = useT();
  const rotuloHerda = modo === "pessoa" ? t("Do departamento") : t("Padrão do papel");

  const mudarRecurso = (r: Recurso, campo: "visibilidade" | Acao, v: string) => {
    const atual = { ...(valor.recursos?.[r] ?? {}) } as Record<string, unknown>;
    if (v === HERDA) delete atual[campo];
    else atual[campo] = campo === "visibilidade" ? v : v === "sim";
    const recursos = { ...(valor.recursos ?? {}) } as NonNullable<Permissoes["recursos"]>;
    if (Object.keys(atual).length === 0) delete recursos[r];
    else recursos[r] = atual as never;
    const proximo: Permissoes = { ...valor, recursos };
    if (Object.keys(recursos).length === 0) delete proximo.recursos;
    onChange(proximo);
  };

  const mudarLista = (chave: "canais" | "funis", ids: string[] | undefined) => {
    const proximo = { ...valor };
    if (ids === undefined) delete proximo[chave];
    else proximo[chave] = ids;
    onChange(proximo);
  };

  const herdadoTxt = (r: Recurso, campo: "visibilidade" | Acao) => {
    if (!herdado) return "";
    const v = herdado.recursos[r][campo];
    return ` (${typeof v === "boolean" ? (v ? t("Permitido") : t("Bloqueado")) : t(ROTULO_DO_NIVEL[v])})`;
  };

  const ajustado = (r: Recurso, campo: "visibilidade" | Acao) =>
    modo === "pessoa" && valor.recursos?.[r]?.[campo] !== undefined;

  return (
    <div className="flex flex-col gap-6">
      <div className="max-h-[40vh] overflow-auto rounded-md border">
        <table className="w-full min-w-[620px] text-sm">
          <caption className="sr-only">{t("Permissões por módulo")}</caption>
          <thead className="sticky top-0 z-10 bg-muted text-left">
            <tr>
              <th scope="col" className="px-3 py-2 font-medium">{t("Módulo")}</th>
              <th scope="col" className="px-3 py-2 font-medium">{t("O que vê")}</th>
              <th scope="col" className="px-3 py-2 font-medium">{t("Excluir")}</th>
              <th scope="col" className="px-3 py-2 font-medium">{t("Exportar")}</th>
            </tr>
          </thead>
          <tbody>
            {RECURSOS.map((r) => {
              const niveis: Nivel[] = COM_RESPONSAVEL.includes(r)
                ? ["nenhum", "meus", "departamento", "todos"]
                : ["nenhum", "todos"];
              const vis = valor.recursos?.[r]?.visibilidade;
              return (
                <tr key={r} className="border-t">
                  <th scope="row" className="px-3 py-2 text-left font-medium">{t(ROTULO_DO_RECURSO[r])}</th>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-2">
                      <Select value={vis ?? HERDA} onValueChange={(v) => mudarRecurso(r, "visibilidade", v)} disabled={desabilitado}>
                        <SelectTrigger className="w-[230px]" aria-label={`${t("O que vê em")} ${t(ROTULO_DO_RECURSO[r])}`}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={HERDA}>{rotuloHerda + herdadoTxt(r, "visibilidade")}</SelectItem>
                          {niveis.map((n) => (
                            <SelectItem key={n} value={n}>
                              {n === "todos" && !COM_RESPONSAVEL.includes(r) ? t("Conforme o papel") : t(ROTULO_DO_NIVEL[n])}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {ajustado(r, "visibilidade") ? <Badge variant="outline">{t("Ajustado")}</Badge> : null}
                    </div>
                  </td>
                  {(["excluir", "exportar"] as const).map((acao) => (
                    <td key={acao} className="px-3 py-2">
                      {PISO_DA_ACAO[r][acao] ? (
                        <div className="flex items-center gap-2">
                          <Select
                            value={valor.recursos?.[r]?.[acao] === undefined ? HERDA : valor.recursos?.[r]?.[acao] ? "sim" : "nao"}
                            onValueChange={(v) => mudarRecurso(r, acao, v)}
                            disabled={desabilitado}
                          >
                            <SelectTrigger className="w-[180px]" aria-label={`${t(acao === "excluir" ? "Excluir" : "Exportar")} ${t("em")} ${t(ROTULO_DO_RECURSO[r])}`}>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value={HERDA}>{rotuloHerda + herdadoTxt(r, acao)}</SelectItem>
                              <SelectItem value="sim">{t("Permitido")}</SelectItem>
                              <SelectItem value="nao">{t("Bloqueado")}</SelectItem>
                            </SelectContent>
                          </Select>
                          {ajustado(r, acao) ? <Badge variant="outline">{t("Ajustado")}</Badge> : null}
                        </div>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">
        {t("O papel é o limite: nada aqui dá a alguém mais do que o papel já permite. Administradores veem tudo.")}
      </p>

      <SeletorDeLista
        titulo={t("Canais (números de atendimento)")}
        ajuda={t("Só vê, responde e recebe conversas destes números.")}
        modo={modo}
        valor={valor.canais}
        itens={canais}
        herdado={herdado?.canais}
        onChange={(ids) => mudarLista("canais", ids)}
        desabilitado={desabilitado}
      />
      <SeletorDeLista
        titulo={t("Funis")}
        ajuda={t("Só vê os negócios destes funis.")}
        modo={modo}
        valor={valor.funis}
        itens={funis}
        herdado={herdado?.funis}
        onChange={(ids) => mudarLista("funis", ids)}
        desabilitado={desabilitado}
      />
    </div>
  );
}

function SeletorDeLista(props: {
  titulo: string;
  ajuda: string;
  modo: "departamento" | "pessoa";
  valor: string[] | undefined;
  itens: ItemDaLista[];
  herdado?: string[];
  onChange: (ids: string[] | undefined) => void;
  desabilitado?: boolean;
}) {
  const t = useT();
  const { valor, itens, modo } = props;
  // Departamento: ausente e [] dão no mesmo ("todos"). Pessoa: ausente herda.
  const derivado = valor === undefined ? (modo === "pessoa" ? "herda" : "todos") : valor.length === 0 ? "todos" : "estes";
  // "Só os selecionados" sem nada marcado ainda salvaria [] (= todos): a escolha fica na tela até marcar algo.
  const [escolhaLocal, setEscolhaLocal] = useState<string | null>(null);
  const estado = escolhaLocal ?? derivado;
  const marcados = new Set(valor ?? []);
  const id = `lista-${props.titulo}`;
  return (
    <fieldset className="flex flex-col gap-3" disabled={props.desabilitado}>
      <legend className="text-sm font-medium">{props.titulo}</legend>
      <p className="text-xs text-muted-foreground">{props.ajuda}</p>
      <Select
        value={estado}
        onValueChange={(v) => {
          setEscolhaLocal(v === "estes" ? "estes" : null);
          props.onChange(v === "herda" ? undefined : v === "todos" ? [] : [...marcados]);
        }}
      >
        <SelectTrigger className="w-full sm:w-[320px]" aria-label={props.titulo}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {modo === "pessoa" ? (
            <SelectItem value="herda">
              {t("Do departamento")}
              {props.herdado ? ` (${props.herdado.length === 0 ? t("todos") : `${props.herdado.length} ${t("selecionado(s)")}`})` : ""}
            </SelectItem>
          ) : null}
          <SelectItem value="todos">{t("Todos")}</SelectItem>
          <SelectItem value="estes">{t("Só os selecionados")}</SelectItem>
        </SelectContent>
      </Select>
      {estado === "estes" ? (
        <div className="grid gap-2 sm:grid-cols-2">
          {itens.length === 0 ? <p className="text-sm text-muted-foreground">{t("Nada cadastrado ainda.")}</p> : null}
          {itens.map((i) => (
            <Label key={i.id} htmlFor={`${id}-${i.id}`} className="flex min-h-11 items-center gap-2 rounded-md border px-3 py-2 font-normal">
              <input
                id={`${id}-${i.id}`}
                type="checkbox"
                className="size-4 accent-primary"
                checked={marcados.has(i.id)}
                onChange={(e) => {
                  const prox = new Set(marcados);
                  if (e.target.checked) prox.add(i.id);
                  else prox.delete(i.id);
                  props.onChange([...prox]);
                }}
              />
              {i.rotulo}
            </Label>
          ))}
          {marcados.size === 0 ? (
            <p className="text-xs text-destructive sm:col-span-2">{t("Nenhum selecionado vale como todos. Marque ao menos um.")}</p>
          ) : null}
        </div>
      ) : null}
    </fieldset>
  );
}
