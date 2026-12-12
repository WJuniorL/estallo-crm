/**
 * ESCOLHER OPENROUTER NO INSTALADOR NÃO PODE SER UMA PERGUNTA DECORATIVA.
 *
 * O `install.sh` passou a oferecer OpenRouter como PRIMEIRA opção de "qual IA
 * vai atender". A partir daí, cada lugar que só conhece anthropic/openai vira
 * um buraco na instalação que aceitou o convite — e os buracos são mudos, que é
 * o que os torna caros:
 *
 *  - `resolveOrgLlmConfig` não tinha ramo de fallback de env para openrouter:
 *    numa instalação sem `ANTHROPIC_API_KEY`, TUDO que passa pelo seam lançava
 *    `LlmNotConfiguredError`. Na derivação de mídia isso acontecia ANTES do
 *    mecanismo de aviso: 5 tentativas, `media_derived_status='failed'`, zero
 *    avisos na Central, só um `logger.error` no log do contêiner.
 *  - `modelCapabilities('openrouter', 'openai/gpt-4o')` devolvia
 *    `{image:false}`, porque a capacidade era do PROVEDOR e num roteador ela é
 *    do MODELO. O comprovante do cliente virava marcador e o aviso afirmava "o
 *    modelo openai/gpt-4o não enxerga imagens" — falso, e gravado para o
 *    operador ler.
 *  - `lib/env.ts` avisava no boot que a IA ia ficar muda por falta de chave —
 *    numa instalação em que ela não ia ficar.
 */
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  capacidadeEhConhecida,
  modelCapabilities,
} from "@/lib/agent-engine/edge/llm/capabilities";
import { llmEdgeConfigFromEnv } from "@/lib/agent-engine/edge/llm/credentials";

describe("a chave da OpenRouter chega ao seam", () => {
  it("llmEdgeConfigFromEnv carrega OPENROUTER_API_KEY", () => {
    const cfg = llmEdgeConfigFromEnv({ OPENROUTER_API_KEY: "sk-or-v1-teste" });
    expect(
      cfg.openrouterApiKey,
      "sem isto, a instalação só-OpenRouter não tem chave que o seam aceite e tudo morre com llm_not_configured",
    ).toBe("sk-or-v1-teste");
  });

  it("chave vazia não vira string vazia (o mesmo cuidado das outras duas)", () => {
    const cfg = llmEdgeConfigFromEnv({ OPENROUTER_API_KEY: "" });
    expect(cfg.openrouterApiKey).toBeUndefined();
  });

  it("o resolvedor tem o ramo de fallback para openrouter", () => {
    // Comportamental seria melhor, mas `resolveOrgLlmConfig` exige `pg.Pool` e
    // decifragem AES — está coberto no invariante com Postgres real. Aqui o
    // alvo é a existência do RAMO, que é o que faltava.
    const fonte = readFileSync("lib/agent-engine/edge/llm/credentials.ts", "utf8");
    expect(fonte).toMatch(/openrouter: cfg\.openrouterApiKey/);
  });
});

describe("capacidade num roteador é do MODELO, não do provedor", () => {
  it("o instrumento distingue os providers conhecidos (controle positivo)", () => {
    expect(modelCapabilities("anthropic", "claude-sonnet-4-6").image).toBe(true);
    expect(modelCapabilities("provedor-que-nao-existe", "qualquer").image).toBe(false);
  });

  it("openrouter + modelo de fabricante com visão enxerga imagem", () => {
    expect(
      modelCapabilities("openrouter", "openai/gpt-4o").image,
      "o comprovante do cliente virava marcador, e o aviso afirmava que o gpt-4o não enxerga imagens",
    ).toBe(true);
    expect(modelCapabilities("openrouter", "anthropic/claude-sonnet-4-6").image).toBe(true);
  });

  it("openrouter + fabricante desconhecido continua conservador", () => {
    // Conservador é o desfecho certo aqui: mandar imagem para um modelo que não
    // a aceita quebra o turno inteiro. O que muda é o que se DIZ sobre isso.
    expect(modelCapabilities("openrouter", "fabricante-x/modelo-y").image).toBe(false);
  });

  it("'não sei' é distinguível de 'não consegue'", () => {
    // Sem esta distinção, o aviso ao operador afirma uma limitação que ninguém
    // verificou — e ele vai trocar de modelo por causa de uma frase inventada.
    expect(capacidadeEhConhecida("openrouter", "openai/gpt-4o")).toBe(true);
    expect(capacidadeEhConhecida("openrouter", "fabricante-x/modelo-y")).toBe(false);
    expect(capacidadeEhConhecida("anthropic", "claude-sonnet-4-6")).toBe(true);
  });

  it("embedding/tts continuam rebaixados mesmo num fabricante capaz", () => {
    expect(modelCapabilities("openrouter", "openai/text-embedding-3-small").image).toBe(false);
  });
});

describe("o worker de mídia", () => {
  it("a chave da OpenRouter é passada ao seam da derivação", () => {
    const fonte = readFileSync("workers/media-derive-worker.ts", "utf8");
    expect(fonte).toMatch(/openrouterApiKey: process\.env\.OPENROUTER_API_KEY/);
  });
});
