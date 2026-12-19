import { celulaDeCsv } from "@/lib/contacts/em-massa";
import { nomeDoContato } from "@/lib/contacts/rotulo-do-contato";

/**
 * A PLANILHA QUE SAI DO FUNIL — o espelho da que entra (`lib/leads/planilha.ts`).
 *
 * Os cabeçalhos das primeiras colunas são os que o importador reconhece, na
 * mesma ordem do modelo, de modo que exportar, ajustar e importar de volta
 * funciona. `etapa`, `situacao`, `criado_em` e `id` só informam: o importador
 * os conhece e os ignora em silêncio (um lead importado nasce na primeira etapa
 * aberta, nunca fechado).
 */
export interface LinhaExportadaDeLead {
  id: string;
  title: string;
  description: string | null;
  value_cents: number | null;
  source: string | null;
  tags: string[] | null;
  status: string;
  created_at: string;
  etapa: string | null;
  contato: {
    name?: string | null;
    display_name?: string | null;
    phone_number?: string | null;
    email?: string | null;
  } | null;
}

const SITUACAO: Record<string, string> = { open: "aberto", won: "ganho", lost: "perdido" };

/** `1200,50` — vírgula decimal, sem milhar: é como o importador lê "1.200,50" e "1200,50". */
function valorDaCelula(cents: number | null): string {
  if (cents === null || cents === undefined) return "";
  const reais = Math.trunc(cents / 100);
  const centavos = String(Math.abs(cents % 100)).padStart(2, "0");
  return `${reais},${centavos}`;
}

const COLUNAS: Array<[string, (l: LinhaExportadaDeLead) => string]> = [
  ["nome", (l) => l.title],
  ["nome do contato", (l) => nomeDoContato(l.contato ?? null) ?? ""],
  ["telefone", (l) => l.contato?.phone_number ?? ""],
  ["email", (l) => l.contato?.email ?? ""],
  ["valor", (l) => valorDaCelula(l.value_cents)],
  ["origem", (l) => l.source ?? ""],
  ["tags", (l) => (l.tags ?? []).join(";")],
  ["observacao", (l) => l.description ?? ""],
  ["etapa", (l) => l.etapa ?? ""],
  ["situacao", (l) => SITUACAO[l.status] ?? l.status],
  ["criado_em", (l) => l.created_at],
  ["id", (l) => l.id],
];

/** CSV com BOM (o Excel em português abre acentuado), `,` e proteção contra fórmula. */
export function csvDosLeads(leads: readonly LinhaExportadaDeLead[]): string {
  const linhas = [COLUNAS.map(([nome]) => nome).join(",")];
  for (const l of leads) linhas.push(COLUNAS.map(([, ler]) => celulaDeCsv(ler(l))).join(","));
  return "﻿" + linhas.join("\r\n") + "\r\n";
}
