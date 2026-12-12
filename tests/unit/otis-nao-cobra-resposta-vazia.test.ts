/**
 * A chamada que dá certo no provedor mas não entrega nada a quem perguntou
 * grava a linha (o custo é medido) com ZERO coins.
 */
import { describe, expect, it, vi } from "vitest";

import { runModelCall } from "@/lib/agent-engine/edge/llm/run-model-call";

process.env.AI_PROVIDER = "anthropic";

async function coinsGravados(texto: string, entregou?: (t: string) => boolean) {
  let coins: unknown;
  const query = vi.fn(async (sql: string, params: unknown[] = []) => {
    if (sql.includes("settings->'llm'")) {
      return { rows: [{ llm: { provider: "anthropic", default_model: "claude-padrao", params: {}, enabled_models: [] } }] };
    }
    if (sql.includes("insert into llm_calls")) {
      coins = params[15];
      return { rows: [{ id: "call-1" }] };
    }
    return { rows: [] };
  });
  const modelo = () =>
    ({
      specificationVersion: "v3",
      provider: "anthropic",
      modelId: "claude-padrao",
      doGenerate: async () => ({
        content: texto ? [{ type: "text", text: texto }] : [],
        finishReason: { unified: "stop", raw: "stop" },
        usage: { inputTokens: { total: 1 }, outputTokens: { total: 1 } },
        warnings: [],
      }),
    }) as never;
  await runModelCall(
    { query } as never,
    { anthropicApiKey: "sk-teste", cacheTtl: "1h" },
    { tenantId: "22222222-2222-4222-8222-222222222222", purpose: "assistente_otis", messages: [{ role: "user", content: "oi" }], entregou },
    { registry: { anthropic: modelo, openai: modelo, google: modelo, openrouter: modelo } },
  );
  return coins;
}

describe("cobrança só do que foi entregue", () => {
  const entregou = (t: string) => Boolean(t.trim());

  it("com texto, cobra os 5 coins", async () => {
    expect(await coinsGravados("pronto", entregou)).toBe(5);
  });

  it("sem texto, não cobra", async () => {
    expect(await coinsGravados("", entregou)).toBe(0);
  });

  it("quem não declara o critério continua cobrando como antes", async () => {
    expect(await coinsGravados("")).toBe(5);
  });
});
