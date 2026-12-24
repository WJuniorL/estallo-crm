import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const ler = (caminho: string) => readFileSync(caminho, "utf8").replaceAll("\r\n", "\n");
const CSS = ler("app/estallo-tokens.css");

function bloco(seletor: string, css = CSS): Map<string, string> {
  const inicio = css.indexOf(`\n${seletor} {\n`);
  expect(inicio, seletor).toBeGreaterThan(-1);
  const corpo = css.slice(inicio, css.indexOf("\n}", inicio));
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

  it("o hover da opção não tem a cor do fundo do menu em nenhum tema", () => {
    const globais = ler("app/globals.css");
    for (const seletor of [":root", '[data-theme="light"]', '[data-theme="dark"]']) {
      const papeis = bloco(seletor);
      const cores = bloco(seletor, globais);
      const cor = (token: string) => {
        const valor = papeis.get(token)!;
        const alvo = /^var\((--[\w-]+)\)$/.exec(valor)?.[1];
        return alvo ? cores.get(alvo) : valor;
      };
      expect(cor("--ui-option-hover"), seletor).toMatch(/^#/);
      expect(cor("--ui-overlay-bg"), seletor).toMatch(/^#/);
      expect(cor("--ui-option-hover"), seletor).not.toBe(cor("--ui-overlay-bg"));
    }
  });

  it("só declara --ui-*: nenhum token que o produto já usa muda de valor", () => {
    for (const token of [...raiz.keys(), ...escuro.keys()]) expect(token).toMatch(/^--ui-/);
  });
});
