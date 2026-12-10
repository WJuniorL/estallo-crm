/**
 * A CHAVE DA INSTALAÇÃO ATENDE OS WORKERS que chamam o SDK fora do seam
 * (resposta automática, sentimento). O motor é o da plataforma: a organização
 * não escolhe provedor, modelo nem chave, e nada é lido do banco para decidir.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({ env: {} }));

import { modeloDaPlataforma } from "@/lib/ai/gateway";

beforeEach(() => {
  for (const v of ["AI_PROVIDER", "AI_MODEL", "OPENAI_API_KEY", "ANTHROPIC_API_KEY", "OPENROUTER_API_KEY"]) {
    vi.stubEnv(v, "");
  }
});
afterEach(() => vi.unstubAllEnvs());

describe("o worker responde com a chave da instalação", () => {
  it("só com OPENAI_API_KEY responde no modelo padrão", () => {
    vi.stubEnv("OPENAI_API_KEY", "sk-openai");
    const r = modeloDaPlataforma();
    expect(r?.modelId).toBe("openai/gpt-6-luna");
    expect((r?.model as { modelId?: string }).modelId).toBe("gpt-6-luna");
  });

  it("AI_MODEL troca o modelo", () => {
    vi.stubEnv("OPENAI_API_KEY", "sk-openai");
    vi.stubEnv("AI_MODEL", "gpt-outro");
    expect(modeloDaPlataforma()?.modelId).toBe("openai/gpt-outro");
  });

  it("sem a chave do provedor configurado não responde, mesmo com a de outro", () => {
    expect(modeloDaPlataforma()).toBeNull();
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant");
    expect(modeloDaPlataforma()).toBeNull();
  });
});
