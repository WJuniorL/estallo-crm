/**
 * Lê a resposta do cliente à pesquisa de NPS.
 *
 * A mesma regra roda no banco (`fn_nps_interpretar_resposta`, migration 0760),
 * que é quem decide de verdade ao receber a mensagem. Esta cópia serve à tela e
 * aos testes; as duas leem `casos-de-resposta.json` e não podem divergir.
 *
 * Vale como nota quando a mensagem NÃO tem "?" e tem EXATAMENTE UM número,
 * inteiro de 0 a 10 e sem zero à esquerda. O que vem depois do número é o motivo
 * escrito junto ("10, porque vocês são simpáticos").
 */
export type RespostaNps = { nota: number; resto: string };

export function interpretarResposta(texto: string): RespostaNps | null {
  if (texto.includes("?")) return null;
  const tokens = texto.match(/[0-9]+/g) ?? [];
  const token = tokens[0];
  if (tokens.length !== 1 || token === undefined || !/^(10|[0-9])$/.test(token)) return null;
  const depois = texto.slice(texto.search(/[0-9]/) + token.length);
  return { nota: Number(token), resto: depois.replace(/^[\s,.;:!)–—-]+/, "").trim() };
}

/** Promotor 9–10, neutro 7–8, detrator 0–6. */
export function classificarNota(nota: number): "promotor" | "neutro" | "detrator" {
  return nota >= 9 ? "promotor" : nota >= 7 ? "neutro" : "detrator";
}
