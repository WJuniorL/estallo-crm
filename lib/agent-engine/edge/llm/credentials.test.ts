import { afterEach, describe, expect, it, vi } from "vitest";

import {
  llmEdgeConfigFromEnv,
  resolveOrgLlmConfig,
  LlmNotConfiguredError,
} from "./credentials";

/** Pool falso: a organização com um `settings.llm` antigo, que não decide mais nada. */
function poolFake(settingsLlm: unknown) {
  return { query: async () => ({ rows: [{ llm: settingsLlm }] }) } as never;
}

const ESCOLHA_ANTIGA = { provider: "anthropic", default_model: "claude-sonnet-4-6" };

afterEach(() => vi.unstubAllEnvs());

describe("resolveOrgLlmConfig — o motor e a chave são da instalação", () => {
  it("usa openai/gpt-6-luna e ignora o que a organização tinha escolhido", async () => {
    vi.stubEnv("AI_PROVIDER", "");
    vi.stubEnv("AI_MODEL", "");
    const out = await resolveOrgLlmConfig(
      poolFake(ESCOLHA_ANTIGA),
      { anthropicApiKey: "sk-ant-x", openaiApiKey: "sk-proj-y" },
      "org-1",
    );
    expect(out).toMatchObject({
      provider: "openai",
      defaultModel: "gpt-6-luna",
      apiKey: "sk-proj-y",
      origemDaChave: "chave_da_instalacao",
    });
  });

  it("AI_PROVIDER e AI_MODEL do servidor trocam o motor de todos", async () => {
    vi.stubEnv("AI_PROVIDER", "anthropic");
    vi.stubEnv("AI_MODEL", "claude-sonnet-5");
    const out = await resolveOrgLlmConfig(poolFake({}), { anthropicApiKey: "sk-ant-x" }, "org-1");
    expect(out).toMatchObject({ provider: "anthropic", defaultModel: "claude-sonnet-5", apiKey: "sk-ant-x" });
  });

  it("sem a chave do motor em vigor, recusa sem citar fornecedor", async () => {
    vi.stubEnv("AI_PROVIDER", "");
    const erro = await resolveOrgLlmConfig(
      poolFake(ESCOLHA_ANTIGA),
      { anthropicApiKey: "sk-ant-x" },
      "org-1",
    ).catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(LlmNotConfiguredError);
    expect((erro as Error).message).not.toMatch(/openai|anthropic|gpt|claude|API_KEY/i);
  });
});

describe("llmEdgeConfigFromEnv — o que sai do .env chega ao turno", () => {
  it("leva a chave da OpenAI, não só a da Anthropic", () => {
    const cfg = llmEdgeConfigFromEnv({ ANTHROPIC_API_KEY: "sk-ant-x", OPENAI_API_KEY: "sk-proj-y" });
    expect(cfg.anthropicApiKey).toBe("sk-ant-x");
    expect(cfg.openaiApiKey).toBe("sk-proj-y");
  });

  it("chave ausente continua ausente — string vazia não vira credencial", () => {
    const cfg = llmEdgeConfigFromEnv({ ANTHROPIC_API_KEY: "sk-ant-x", OPENAI_API_KEY: "" });
    expect(cfg).not.toHaveProperty("openaiApiKey");
  });
});
