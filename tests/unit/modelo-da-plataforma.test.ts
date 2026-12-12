import { describe, expect, it } from "vitest";

import { motorDaPlataforma } from "@/lib/ai/modelo-da-plataforma";

describe("motor de IA da plataforma", () => {
  it("sem AI_MODEL, o padrão é um modelo que existe no provedor escolhido", () => {
    expect(motorDaPlataforma({})).toEqual({ provider: "openai", model: "gpt-6-luna" });
    // .env antigo do instalador: provedor gravado, modelo não.
    expect(motorDaPlataforma({ AI_PROVIDER: "anthropic" }).model).toMatch(/^claude-/);
    expect(motorDaPlataforma({ AI_PROVIDER: "openrouter" }).model).toBe("openai/gpt-6-luna");
  });

  it("AI_MODEL vence o padrão", () => {
    expect(motorDaPlataforma({ AI_PROVIDER: "anthropic", AI_MODEL: "outro" }).model).toBe("outro");
  });
});
