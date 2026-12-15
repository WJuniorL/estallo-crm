"use client";
import * as React from "react";

import { useT } from "@/hooks/i18n/useT";
import { ACTION_LABELS, TRIGGER_LABELS, type ActionType, type TriggerEvent } from "./labels";
import { semValor, type LinhaDeCondicao, type OperadorDaCondicao } from "./CondicoesEditor";

export interface AcaoDoResumo {
  type: ActionType;
  config?: unknown;
  only_if?: { conditions: LinhaDeCondicao[]; logic?: "and" | "or" };
  on_error?: "stop" | "continue";
}

const FRASE_DO_OPERADOR: Record<OperadorDaCondicao, string> = {
  eq: "é",
  neq: "não é",
  contains: "contém",
  gte: "≥",
  lte: "≤",
  exists: "tem valor",
  not_exists: "está vazio",
};

function textoDoPrazo(minutos: number, t: (s: string) => string): string {
  if (minutos % 1440 === 0) return `${minutos / 1440} ${minutos === 1440 ? t("dia") : t("dias")}`;
  if (minutos % 60 === 0) return `${minutos / 60} ${minutos === 60 ? t("hora") : t("horas")}`;
  return `${minutos} ${t("minutos")}`;
}

function detalheDaAcao(a: AcaoDoResumo, t: (s: string) => string): string | null {
  const c = (a.config ?? {}) as Record<string, unknown>;
  if (a.type === "wait") {
    if (typeof c.minutes === "number") return `${t("Aguardar")} ${textoDoPrazo(c.minutes, t)}`;
    if (typeof c.until_time === "string") return `${t("Aguardar até as")} ${c.until_time}`;
  }
  if (a.type === "wait_for_reply" && typeof c.timeout_minutes === "number") {
    return `${t("Aguardar a resposta por até")} ${textoDoPrazo(c.timeout_minutes, t)}`;
  }
  if (a.type === "add_tag" && Array.isArray(c.tags) && c.tags.length) return `${t("Adicionar tag")}: ${c.tags.join(", ")}`;
  if (a.type === "send_whatsapp_message" && typeof c.template === "string" && c.template) {
    return `${t("Enviar mensagem no WhatsApp")}: “${c.template.slice(0, 60)}${c.template.length > 60 ? "…" : ""}”`;
  }
  if (a.type === "create_task" && typeof c.titulo === "string" && c.titulo) return `${t("Criar tarefa")}: ${c.titulo}`;
  return null;
}

interface Props {
  gatilho: TriggerEvent | "";
  condicoes: LinhaDeCondicao[];
  logica: "and" | "or";
  acoes: AcaoDoResumo[];
  rotuloDoCampo: (campo: string) => string;
}

/** O resumo da regra em linguagem de gente — o que ela faz, na ordem em que faz. */
export function ResumoDaAutomacao({ gatilho, condicoes, logica, acoes, rotuloDoCampo }: Props) {
  const t = useT();
  const condicao = (c: LinhaDeCondicao) =>
    `${rotuloDoCampo(c.field)} ${t(FRASE_DO_OPERADOR[c.op])}${semValor(c.op) ? "" : ` ${c.value}`}`;
  const completas = condicoes.filter((c) => c.field);
  return (
    <aside aria-label={t("Resumo da automação")} className="space-y-4 rounded-md border border-border bg-card p-4 text-sm">
      <h3 className="text-base font-semibold text-text">{t("Resumo")}</h3>
      <div>
        <p className="font-medium text-text">{t("QUANDO")}</p>
        <p className="text-muted-foreground">{gatilho ? t(TRIGGER_LABELS[gatilho]) : t("Escolha o gatilho")}</p>
      </div>
      <div>
        <p className="font-medium text-text">{t("SE")}</p>
        {completas.length === 0 ? (
          <p className="text-muted-foreground">{t("Sempre (sem condição)")}</p>
        ) : (
          <ul className="list-disc space-y-0.5 pl-4 text-muted-foreground">
            {completas.map((c, i) => (
              <li key={i}>{condicao(c)}</li>
            ))}
            {completas.length > 1 ? (
              <li className="list-none text-xs">{logica === "or" ? t("Basta uma ser verdadeira.") : t("Todas precisam ser verdadeiras.")}</li>
            ) : null}
          </ul>
        )}
      </div>
      <div>
        <p className="font-medium text-text">{t("ENTÃO")}</p>
        {acoes.length === 0 ? (
          <p className="text-muted-foreground">{t("Adicione ao menos uma ação.")}</p>
        ) : (
          <ol className="list-decimal space-y-1 pl-4 text-muted-foreground">
            {acoes.map((a, i) => (
              <li key={i}>
                {detalheDaAcao(a, t) ?? t(ACTION_LABELS[a.type])}
                {a.only_if?.conditions.some((c) => c.field) ? (
                  <span className="block text-xs">
                    {t("só se")} {a.only_if.conditions.filter((c) => c.field).map(condicao).join(a.only_if.logic === "or" ? ` ${t("ou")} ` : ` ${t("e")} `)}
                  </span>
                ) : null}
                {a.on_error === "stop" ? <span className="block text-xs">{t("se falhar, para a automação")}</span> : null}
              </li>
            ))}
          </ol>
        )}
      </div>
    </aside>
  );
}
