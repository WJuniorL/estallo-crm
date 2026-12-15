"use client";
import * as React from "react";

import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { Plus, Trash } from "@/lib/ui/icons";
import { useT } from "@/hooks/i18n/useT";

export type OperadorDaCondicao = "eq" | "neq" | "contains" | "gte" | "lte" | "exists" | "not_exists";

export interface LinhaDeCondicao {
  field: string;
  op: OperadorDaCondicao;
  value: string;
}

export interface CampoCurado {
  value: string;
  label: string;
  op: OperadorDaCondicao;
  /** `stage`: o valor é uma etapa do funil. `bool`: o valor é Sim/Não (`true`/`false`). */
  kind?: "stage" | "bool";
  /**
   * O campo guarda uma LISTA (tags). Em lista, `contains` é pertinência — a tag
   * inteira, sem diferenciar caixa (decisão do dono, #956) —, e chamar isso de
   * "contém" na tela promete o que o motor não faz. O rótulo vira "tem a tag".
   */
  lista?: true;
  sinonimos?: string;
}

const ROTULOS_DE_OPERADOR: Record<OperadorDaCondicao, string> = {
  eq: "é",
  neq: "não é",
  contains: "contém",
  gte: "é maior ou igual a",
  lte: "é menor ou igual a",
  exists: "tem valor",
  not_exists: "está vazio",
};
const SINONIMOS_DE_OPERADOR: Record<OperadorDaCondicao, string> = {
  eq: "igual igualdade corresponde",
  neq: "diferente desigual exclui",
  contains: "inclui possui parte tem",
  gte: "maior acima mínimo pelo menos >=",
  lte: "menor abaixo máximo até <=",
  exists: "preenchido existe informado",
  not_exists: "vazio sem valor ausente em branco",
};
const OPERADORES = Object.keys(ROTULOS_DE_OPERADOR) as OperadorDaCondicao[];

export const semValor = (op: OperadorDaCondicao) => op === "exists" || op === "not_exists";

export function linhaVazia(): LinhaDeCondicao {
  return { field: "", op: "eq", value: "" };
}

/** A linha serve para gravar? (`exists`/`not_exists` não pedem valor.) */
export const linhaCompleta = (c: LinhaDeCondicao) => c.field.trim() !== "" && (semValor(c.op) || c.value.trim() !== "");

interface Props {
  linhas: LinhaDeCondicao[];
  onChange: (linhas: LinhaDeCondicao[]) => void;
  logica: "and" | "or";
  onLogicaChange: (l: "and" | "or") => void;
  campos: CampoCurado[];
  etapas: Array<{ id: string; name: string }>;
  max?: number;
  rotuloDoBotao: string;
  desabilitado?: boolean;
}

/** As linhas de condição (campo · operador · valor) e o E/OU que as une — usadas no SE e no "Só se" de cada ação. */
export function CondicoesEditor({
  linhas,
  onChange,
  logica,
  onLogicaChange,
  campos,
  etapas,
  max = 10,
  rotuloDoBotao,
  desabilitado,
}: Props) {
  const t = useT();
  const [avancadas, setAvancadas] = React.useState<Record<number, boolean>>({});

  const atualizar = (idx: number, patch: Partial<LinhaDeCondicao>) =>
    onChange(linhas.map((c, i) => (i === idx ? { ...c, ...patch } : c)));

  return (
    <div className="space-y-3">
      {linhas.length > 1 ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">{t("A automação roda quando")}</span>
          <div className="w-56">
            <Combobox
              aria-label={t("Como combinar as condições")}
              value={logica}
              onValueChange={(v) => onLogicaChange(v as "and" | "or")}
              placeholder={t("Todas")}
              searchPlaceholder={t("Buscar…")}
              options={[
                { value: "and", label: t("todas as condições forem verdadeiras"), sinonimos: "e and todas" },
                { value: "or", label: t("qualquer condição for verdadeira"), sinonimos: "ou or qualquer" },
              ]}
            />
          </div>
        </div>
      ) : null}
      {linhas.map((cond, idx) => {
        // Linha nova (campo vazio) começa no modo curado — o avançado é escape
        // p/ quem sabe o path; só cai nele sozinho ao EDITAR uma regra cujo
        // campo salvo não está na lista curada.
        const avancada = avancadas[idx] ?? (cond.field !== "" && !campos.some((f) => f.value === cond.field));
        const curado = campos.find((f) => f.value === cond.field);
        return (
          <div key={idx} className="space-y-1 rounded-sm border border-border p-3">
            <div className="flex flex-wrap items-center gap-2">
              {avancada ? (
                <Input
                  className="flex-1 basis-40"
                  value={cond.field}
                  onChange={(e) => atualizar(idx, { field: e.target.value })}
                  placeholder={t("ex: lead.custom_fields.minha_chave")}
                />
              ) : (
                <div className="flex-1 basis-40">
                  <Combobox
                    aria-label={t("Campo")}
                    value={cond.field}
                    onValueChange={(v) => {
                      const f = campos.find((cf) => cf.value === v);
                      atualizar(idx, { field: v, op: f?.op ?? "eq", value: "" });
                    }}
                    placeholder={t("Campo")}
                    searchPlaceholder={t("Buscar campo…")}
                    emptyText={t("Nenhum campo encontrado.")}
                    options={campos.map((f) => ({ value: f.value, label: t(f.label), sinonimos: f.sinonimos }))}
                  />
                </div>
              )}
              <div className="w-48">
                <Combobox
                  aria-label={t("Operador")}
                  value={cond.op}
                  onValueChange={(v) => atualizar(idx, { op: v as OperadorDaCondicao })}
                  placeholder={t("Operador")}
                  searchPlaceholder={t("Buscar…")}
                  options={OPERADORES.map((op) => ({
                    value: op,
                    label: t(curado?.lista && op === "contains" ? "tem a tag" : ROTULOS_DE_OPERADOR[op]),
                    sinonimos: SINONIMOS_DE_OPERADOR[op],
                  }))}
                />
              </div>
              {semValor(cond.op) ? null : curado?.kind === "stage" ? (
                <div className="flex-1 basis-40">
                  <Combobox
                    aria-label={t("Etapa")}
                    value={cond.value}
                    onValueChange={(v) => atualizar(idx, { value: v })}
                    placeholder={t("Etapa")}
                    searchPlaceholder={t("Buscar etapa…")}
                    options={etapas.map((s) => ({ value: s.id, label: s.name }))}
                  />
                </div>
              ) : curado?.kind === "bool" ? (
                <div className="w-32">
                  <Combobox
                    aria-label={t("Valor")}
                    value={cond.value}
                    onValueChange={(v) => atualizar(idx, { value: v })}
                    placeholder={t("Valor")}
                    options={[
                      { value: "true", label: t("Sim"), sinonimos: "positivo verdadeiro" },
                      { value: "false", label: t("Não"), sinonimos: "negativo falso" },
                    ]}
                  />
                </div>
              ) : (
                <Input
                  className="flex-1 basis-40"
                  value={cond.value}
                  inputMode={cond.op === "gte" || cond.op === "lte" ? "decimal" : undefined}
                  onChange={(e) => atualizar(idx, { value: e.target.value })}
                  placeholder={t("Valor")}
                />
              )}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => onChange(linhas.filter((_, i) => i !== idx))}
                aria-label={t("Remover condição")}
              >
                <Trash />
              </Button>
            </div>
            <button
              type="button"
              className="text-xs text-muted-foreground underline underline-offset-4"
              onClick={() => setAvancadas((prev) => ({ ...prev, [idx]: !avancada }))}
            >
              {avancada ? t("usar campo da lista") : t("usar campo avançado")}
            </button>
          </div>
        );
      })}
      <Button
        type="button"
        variant="secondary"
        onClick={() => onChange([...linhas, linhaVazia()])}
        disabled={desabilitado || linhas.length >= max}
      >
        <Plus /> {rotuloDoBotao}
      </Button>
    </div>
  );
}
