import { beforeEach, describe, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({
  AI_GATEWAY_API_KEY: "",
  AI_GATEWAY_BASE_URL: "",
  OPENAI_API_KEY: "",
  OPENROUTER_API_KEY: "",
}));

vi.mock("@/lib/env", () => ({ env }));
vi.mock("@/lib/ai/gateway", () => ({ OPENROUTER_BASE_URL: "https://openrouter.ai/api/v1" }));

import {
  DIMENSOES_DO_EMBEDDING,
  MODELO_DE_EMBEDDING,
  resolverChaveDeEmbedding,
} from "@/lib/ai/embeddings/chave";

beforeEach(() => {
  env.AI_GATEWAY_API_KEY = "";
  env.OPENAI_API_KEY = "";
  env.OPENROUTER_API_KEY = "";
});

describe("resolverChaveDeEmbedding — a chave da instalação", () => {
  it("o modelo e a dimensão são um contrato fixo", () => {
    expect(MODELO_DE_EMBEDDING).toBe("openai/text-embedding-3-small");
    expect(DIMENSOES_DO_EMBEDDING).toBe(1536);
  });

  it("gateway, depois OpenAI, depois OpenRouter", () => {
    env.OPENROUTER_API_KEY = "or";
    expect(resolverChaveDeEmbedding()).toMatchObject({ provedor: "openrouter", apiKey: "or" });
    env.OPENAI_API_KEY = "oa";
    expect(resolverChaveDeEmbedding()).toMatchObject({ provedor: "openai", apiKey: "oa", baseUrl: null });
    env.AI_GATEWAY_API_KEY = "gw";
    expect(resolverChaveDeEmbedding()).toMatchObject({ provedor: "gateway", viaGateway: true });
  });

  it("sem nenhuma, não há chave", () => {
    expect(resolverChaveDeEmbedding()).toBeNull();
  });
});
