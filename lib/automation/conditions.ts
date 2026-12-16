/**
 * Condições do motor de regras: filtros simples sobre o contexto da execução.
 * Campo ausente = condição falsa (nunca erro). Coerção via String() dos dois
 * lados — o value vem sempre como string da UI.
 *
 * Operadores: `eq`/`neq`/`contains` (os de sempre), `gte`/`lte` (comparação
 * numérica) e `exists`/`not_exists` (o dado tem ou não tem valor — ausente,
 * nulo, texto vazio e lista vazia não têm).
 *
 * As condições se combinam com E (todas) por padrão, ou OU (qualquer uma).
 * Lista vazia é sempre verdadeira nos dois modos: uma regra sem filtro vale
 * para todo evento.
 */
export type ConditionOp = "eq" | "neq" | "contains" | "gte" | "lte" | "exists" | "not_exists";

export type ConditionLogic = "and" | "or";

export interface RuleCondition {
  field: string;
  op: ConditionOp;
  value: string;
}

export function resolveField(context: Record<string, unknown>, path: string): unknown {
  let cur: unknown = context;
  for (const part of path.split(".")) {
    if (cur === null || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

function temValor(raw: unknown): boolean {
  if (raw === undefined || raw === null) return false;
  if (typeof raw === "string") return raw.trim() !== "";
  if (Array.isArray(raw)) return raw.length > 0;
  return true;
}

function matches(cond: RuleCondition, context: Record<string, unknown>): boolean {
  const raw = resolveField(context, cond.field);
  if (cond.op === "exists") return temValor(raw);
  if (cond.op === "not_exists") return !temValor(raw);
  if (raw === undefined || raw === null) return cond.op === "neq";
  if (cond.op === "gte" || cond.op === "lte") {
    // Número com os dois lados finitos; qualquer outra coisa não compara.
    const a = typeof raw === "number" ? raw : Number(String(raw).replace(",", "."));
    const b = Number(cond.value.replace(",", "."));
    if (!Number.isFinite(a) || !Number.isFinite(b) || String(raw).trim() === "" || cond.value.trim() === "") {
      return false;
    }
    return cond.op === "gte" ? a >= b : a <= b;
  }
  if (cond.op === "contains") {
    // Um operador, um significado (#956). Em lista ele exigia a tag IDÊNTICA,
    // com caixa, enquanto em texto já era "contém" sem caixa — e a tela chama os
    // dois de "contém". Quem escreve a regra digita "Google" e a tag guardada é
    // `google` (o editor do Inbox grava em minúsculas) ou `google ads`.
    const alvo = cond.value.toLowerCase();
    // Em LISTA o operador é pertinência: a tag inteira, sem diferenciar caixa
    // (decisão do dono, #956): "Google" pega `google` e NÃO pega `google ads`,
    // porque uma atualização não pode fazer uma regra que dispara WhatsApp
    // alcançar quem ela não alcançava. Em TEXTO segue sendo "contém" de verdade.
    if (Array.isArray(raw)) return raw.some((item) => String(item).toLowerCase() === alvo);
    return String(raw).toLowerCase().includes(alvo);
  }
  const equal = String(raw) === cond.value;
  return cond.op === "eq" ? equal : !equal;
}

export function evaluateConditions(
  conditions: RuleCondition[],
  context: Record<string, unknown>,
  logic: ConditionLogic = "and",
): boolean {
  if (conditions.length === 0) return true;
  return logic === "or"
    ? conditions.some((c) => matches(c, context))
    : conditions.every((c) => matches(c, context));
}
