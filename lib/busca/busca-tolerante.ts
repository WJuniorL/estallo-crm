/**
 * Busca tolerante dos seletores (gatilho, campo, operador, ação, etapa...):
 * ignora acento e caixa, entende vários termos, sinônimos e erro de digitação.
 * Pura e sem dependência — o `Combobox` só ordena com ela.
 */
export interface OpcaoBuscavel {
  value: string;
  label: string;
  /** Palavras relacionadas que também acham a opção ("tag" → etiqueta). */
  sinonimos?: string;
}

export const normalizar = (v: unknown): string =>
  String(v ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

export function distanciaDeEdicao(a: string, b: string): number {
  let anterior = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const atual = [i];
    for (let j = 1; j <= b.length; j++) {
      atual[j] = Math.min(
        (atual[j - 1] ?? 0) + 1,
        (anterior[j] ?? 0) + 1,
        (anterior[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    anterior = atual;
  }
  return anterior[b.length] ?? 0;
}

/** Quão bem um termo casa com as palavras: 0 = não casa. */
function casarTermo(termo: string, palavras: string[]): number {
  let melhor = 0;
  for (const palavra of palavras) {
    if (termo === palavra) melhor = Math.max(melhor, 100);
    else if (palavra.startsWith(termo)) melhor = Math.max(melhor, 85);
    else if (termo.length >= 4 && palavra.includes(termo)) melhor = Math.max(melhor, 70);
    else if (termo.length >= 3 && Math.abs(termo.length - palavra.length) <= 2) {
      const d = distanciaDeEdicao(termo, palavra);
      if (d <= (termo.length >= 6 ? 2 : 1)) melhor = Math.max(melhor, 45 - d);
    }
  }
  return melhor;
}

/** 0 = a opção não serve para a busca; quanto maior, mais relevante. Busca vazia = tudo (1). */
export function pontuar(opcao: OpcaoBuscavel, busca: string): number {
  const q = normalizar(busca);
  if (!q) return 1;
  const nome = normalizar(opcao.label);
  const sinonimos = normalizar(opcao.sinonimos);
  if (nome === q) return 10000;
  if (nome.startsWith(q)) return 9000;
  if (nome.includes(q)) return 8000;
  if ((` ${sinonimos} `).includes(` ${q} `)) return 7000;
  if (q.length >= 4 && sinonimos.split(" ").some((p) => p.startsWith(q))) return 6000;
  const palavrasDoNome = nome.split(" ");
  const palavrasDosSinonimos = sinonimos.split(" ").filter(Boolean);
  let total = 0;
  for (const termo of q.split(" ")) {
    const m = Math.max(casarTermo(termo, palavrasDoNome), casarTermo(termo, palavrasDosSinonimos) * 0.75);
    if (!m) return 0;
    total += m;
  }
  return total;
}

export function filtrarOrdenado<T extends OpcaoBuscavel>(opcoes: readonly T[], busca: string): T[] {
  return opcoes
    .map((o, i) => ({ o, i, p: pontuar(o, busca) }))
    .filter((x) => x.p > 0)
    .sort((a, b) => b.p - a.p || a.i - b.i)
    .map((x) => x.o);
}
