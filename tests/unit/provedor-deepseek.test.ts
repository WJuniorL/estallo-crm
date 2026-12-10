/**
 * A DEEPSEEK É PROVEDOR DE PRIMEIRA CLASSE — as duas pontas da corrente.
 *
 * A migration 0127 abriu `provider` no banco e transferiu a garantia para
 * `lib/ai/pontos/provedores.ts`. `tests/unit/provedores-x-registry.test.ts` casa
 * a lista com o registry genérico; ESTE arquivo prende o caso concreto que
 * motivou a abertura seguinte — para que a próxima sessão não precise redescobrir
 * que "entrar na lista" é só a metade.
 *
 * Os dois caminhos que a DeepSeek atravessa e que este arquivo trava:
 *
 *  - EXECUÇÃO: o registry de produção e o runtime de ensaio sabem instanciar
 *    deepseek como OpenAI-compatível (base URL própria, sem SDK novo).
 */
import { describe, expect, it } from "vitest";

import { createDefaultRegistry } from "@/lib/agent-engine/edge/llm/providers";
import { ehProvedorSuportado, IDS_DE_PROVEDOR, PROVEDOR_POR_ID } from "@/lib/ai/pontos/provedores";
import { buildModel } from "@/lib/ai/runtime/agent";

describe("DeepSeek está na lista", () => {
  it("está na lista única de provedores", () => {
    expect(IDS_DE_PROVEDOR).toContain("deepseek");
    expect(ehProvedorSuportado("deepseek")).toBe(true);
  });

});

describe("DeepSeek é executável", () => {
  it("declara os campos que a tela precisa", () => {
    const p = PROVEDOR_POR_ID.get("deepseek");
    expect(p).toBeDefined();
    expect(p!.rotulo.trim().length).toBeGreaterThan(0);
    expect(p!.quandoUsar.trim().length).toBeGreaterThan(20);
    expect(p!.aceitaEndpointProprio).toBe(true);
    expect(p!.catalogoSincronizavel).toBe(true);
    expect(p!.ondePegarAChave).toMatch(/^https:\/\//);
    expect(p!.prefixoDaChave).toBe("sk-…");
  });

  it("o registry de PRODUÇÃO tem a fábrica", () => {
    expect(createDefaultRegistry()["deepseek"]).toBeTypeOf("function");
  });

  it("a fábrica honra um endpoint próprio (é OpenAI-compatível)", () => {
    const modelo = createDefaultRegistry()["deepseek"]!(
      "sk-de-teste",
      "deepseek-flash",
      "https://gateway.exemplo/v1",
    );
    expect(modelo).toBeDefined();
  });

  it("o runtime de ENSAIO executa deepseek (buildModel)", () => {
    expect(() => buildModel("deepseek", "sk-de-teste", "deepseek-flash")).not.toThrow();
  });

});
