import { describe, expect, it } from "vitest";
import { PONTOS_DE_IA } from "@/lib/ai/pontos/registro";
import { coinsDaChamada, PRECO_EM_COINS } from "./precos";

describe("preço fixo em Otis Coins", () => {
  it("todo ponto de IA tem preço declarado, mesmo que zero", () => {
    expect(PONTOS_DE_IA.filter((p) => !(p.id in PRECO_EM_COINS)).map((p) => p.id)).toEqual([]);
  });

  it("cobra a resposta ao cliente, não os passos embutidos nem a falha", () => {
    expect(coinsDaChamada("agent_turn")).toBe(2);
    expect(coinsDaChamada("transcricao_de_audio")).toBe(1);
    expect(coinsDaChamada("visao_de_imagem")).toBe(1);
    expect(coinsDaChamada("jailbreak_detect")).toBe(0);
    expect(coinsDaChamada("agent_turn", true)).toBe(0);
    expect(coinsDaChamada("ponto_que_nao_existe")).toBe(0);
  });
});
