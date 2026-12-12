/**
 * A REQUESTY É PROVEDOR DE PRIMEIRA CLASSE, e é ROTEADOR.
 *
 * Mesmo formato de `provedor-deepseek.test.ts`: `provedores-x-registry.test.ts`
 * casa a lista com o registry genérico, e ESTE arquivo prende o caso concreto.
 * A diferença para a DeepSeek é que a Requesty revende modelos de vários
 * fabricantes, como a OpenRouter, e por isso atravessa também os pontos que só
 * roteador atravessa:
 *
 *  - EXECUÇÃO: o registry de produção e o runtime de ensaio instanciam a
 *    Requesty como OpenAI-compatível, em Chat Completions.
 *  - ROTEADOR: a capacidade sai do prefixo do fabricante no id.
 */
import { describe, expect, it } from "vitest";

import { ehRoteador, modelCapabilities } from "@/lib/agent-engine/edge/llm/capabilities";
import { createDefaultRegistry } from "@/lib/agent-engine/edge/llm/providers";
import { ehProvedorSuportado, IDS_DE_PROVEDOR, PROVEDOR_POR_ID } from "@/lib/ai/pontos/provedores";
import { buildModel } from "@/lib/ai/runtime/agent";

describe("Requesty está na lista", () => {
  it("está na lista única de provedores", () => {
    expect(IDS_DE_PROVEDOR).toContain("requesty");
    expect(ehProvedorSuportado("requesty")).toBe(true);
  });

});

describe("Requesty é executável", () => {
  it("declara os campos que a tela precisa", () => {
    const p = PROVEDOR_POR_ID.get("requesty");
    expect(p).toBeDefined();
    expect(p!.rotulo.trim().length).toBeGreaterThan(0);
    expect(p!.quandoUsar.trim().length).toBeGreaterThan(20);
    expect(p!.aceitaEndpointProprio).toBe(true);
    expect(p!.catalogoSincronizavel).toBe(true);
    expect(p!.ondePegarAChave).toMatch(/^https:\/\//);
    expect(p!.prefixoDaChave).toBe("rqsty-…");
  });

  it("o registry de PRODUÇÃO tem a fábrica, em Chat Completions", () => {
    const fabrica = createDefaultRegistry()["requesty"];
    expect(fabrica).toBeTypeOf("function");
    const modelo = fabrica!("k", "openai/gpt-4o-mini") as { provider?: string };
    expect(modelo.provider).toBe("openai.chat");
  });

  it("a fábrica honra um endpoint próprio (região da Europa, gateway)", () => {
    const modelo = createDefaultRegistry()["requesty"]!(
      "k",
      "openai/gpt-4o-mini",
      "https://gateway.exemplo/v1",
    );
    expect(modelo).toBeDefined();
  });

  it("o runtime de ENSAIO executa requesty (buildModel)", () => {
    expect(() => buildModel("requesty", "k", "openai/gpt-4o-mini")).not.toThrow();
  });

});

describe("Requesty é ROTEADOR", () => {
  it("a capacidade sai do fabricante no prefixo do id", () => {
    expect(ehRoteador("requesty")).toBe(true);
    expect(modelCapabilities("requesty", "openai/gpt-4o-mini")).toEqual(
      modelCapabilities("openai", "gpt-4o-mini"),
    );
  });
});
