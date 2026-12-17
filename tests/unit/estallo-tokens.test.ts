import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const CSS = readFileSync("app/estallo-tokens.css", "utf8").replaceAll("\r\n", "\n");

function bloco(seletor: string): Map<string, string> {
  const inicio = CSS.indexOf(`\n${seletor} {\n`);
  expect(inicio, seletor).toBeGreaterThan(-1);
  const corpo = CSS.slice(inicio, CSS.indexOf("\n}", inicio));
  return new Map([...corpo.matchAll(/^\s*(--[\w-]+):\s*(.+);$/gm)].map((m) => [m[1]!, m[2]!]));
}

describe("tokens --ui-* do Design System v2", () => {
  const raiz = bloco(":root");
  const claro = bloco('[data-theme="light"]');
  const escuro = bloco('[data-theme="dark"]');

  it("o claro em subárvore espelha o :root e cobre os mesmos papéis do escuro", () => {
    expect(claro.size).toBeGreaterThan(20);
    expect([...claro.keys()].sort()).toEqual([...escuro.keys()].sort());
    for (const [token, valor] of claro) expect(raiz.get(token), token).toBe(valor);
  });

  it("só declara --ui-*: nenhum token que o produto já usa muda de valor", () => {
    for (const token of [...raiz.keys(), ...escuro.keys()]) expect(token).toMatch(/^--ui-/);
  });
});
