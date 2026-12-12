import { describe, expect, it } from "vitest";

import { preservarEdicoes } from "./seed";

const CATALOGO = { nome: "Essencial", franquia_coins: 2500, max_passos_agente: 10, max_mensagens_historico: 20, max_tokens_historico: 8000, max_trechos_base: 5 };
const { nome: _nome, ...IGUAL } = CATALOGO;

describe("o seed dos planos não desfaz a edição da tela", () => {
  it("valor editado fica no banco e é anunciado", () => {
    const { dados, mantidos } = preservarEdicoes(CATALOGO, { ...IGUAL, franquia_coins: 4000, updated_by: "u" });
    expect(dados).not.toHaveProperty("franquia_coins");
    expect(dados.max_passos_agente).toBe(10);
    expect(mantidos).toEqual(["franquia_coins = 4000 (catálogo: 2500)"]);
  });
  it("vazio escolhido na tela fica; vazio de quem nunca editou é preenchido", () => {
    expect(preservarEdicoes(CATALOGO, { ...IGUAL, max_trechos_base: null, updated_by: "u" }).dados).not.toHaveProperty("max_trechos_base");
    expect(preservarEdicoes(CATALOGO, { ...IGUAL, max_trechos_base: null, updated_by: null }).dados.max_trechos_base).toBe(5);
  });
  it("plano novo (ou --sobrescrever) leva o catálogo inteiro", () => {
    expect(preservarEdicoes(CATALOGO, undefined).dados).toEqual(CATALOGO);
  });
});
