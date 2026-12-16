import { createAutomationRuleSchema, type CreateAutomationRuleInput } from "@/lib/schemas/webhooks";

/** Marca do arquivo: sem ela, um JSON qualquer não é aceito como importação. */
export const FORMATO_DE_AUTOMACOES = "estallo-automacoes";

interface RegraExportavel {
  name: string;
  trigger_event: string;
  trigger_config?: unknown;
  conditions?: unknown;
  condition_logic?: unknown;
  settings?: unknown;
  actions: unknown;
}

/**
 * O arquivo leva só o que define a regra — nunca id, dono, estado ligado/desligado
 * nem histórico. Ids de funil, etapa e agente dentro das ações são da organização
 * de origem: a importação os recusa pelo schema se não valerem na de destino.
 */
export function exportarAutomacoes(regras: RegraExportavel[]): string {
  return JSON.stringify(
    {
      formato: FORMATO_DE_AUTOMACOES,
      versao: 1,
      automacoes: regras.map((r) => ({
        name: r.name,
        trigger_event: r.trigger_event,
        trigger_config: r.trigger_config ?? {},
        conditions: r.conditions ?? [],
        condition_logic: r.condition_logic ?? "and",
        settings: r.settings ?? {},
        actions: r.actions,
      })),
    },
    null,
    2,
  );
}

export interface ResultadoDaImportacao {
  validas: CreateAutomationRuleInput[];
  /** Uma frase por regra recusada, com o nome (ou a posição) dela. */
  erros: string[];
}

export function lerAutomacoes(texto: string): ResultadoDaImportacao {
  let bruto: unknown;
  try {
    bruto = JSON.parse(texto);
  } catch {
    return { validas: [], erros: ["O arquivo não é um JSON válido."] };
  }
  const arquivo = bruto as { formato?: unknown; automacoes?: unknown } | null;
  if (!arquivo || arquivo.formato !== FORMATO_DE_AUTOMACOES || !Array.isArray(arquivo.automacoes)) {
    return { validas: [], erros: ["Este arquivo não é uma exportação de automações."] };
  }
  const validas: CreateAutomationRuleInput[] = [];
  const erros: string[] = [];
  arquivo.automacoes.forEach((item, i) => {
    const r = createAutomationRuleSchema.safeParse(item);
    if (r.success) validas.push(r.data);
    else {
      const nome = (item as { name?: unknown } | null)?.name;
      erros.push(`${typeof nome === "string" && nome ? nome : `#${i + 1}`}: ${r.error.issues[0]?.message ?? "inválida"}`);
    }
  });
  return { validas, erros };
}
