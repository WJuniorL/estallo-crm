import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A IA é a da instalação: faltar a chave do motor escolhido deixa todo agente
 * mudo, e o boot diz o nome da variável a quem opera o servidor.
 */
const AVISO = "a inteligência artificial desta instalação não responde";

function ambienteMinimo(): void {
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://teste.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-teste");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-role-teste");

  vi.stubEnv("AI_PROVIDER", "");
  vi.stubEnv("AI_GATEWAY_API_KEY", "");
  vi.stubEnv("ANTHROPIC_API_KEY", "");
  vi.stubEnv("OPENROUTER_API_KEY", "");
  vi.stubEnv("OPENAI_API_KEY", "");
  // Evita ruído de outro aviso de boot sem relação com esta issue.
  vi.stubEnv("IMPERSONATE_COOKIE_SECRET", "x".repeat(32));
}

async function avisosDoBoot(): Promise<string[]> {
  const avisos: string[] = [];
  vi.spyOn(console, "warn").mockImplementation((...args) => {
    avisos.push(args.join(" "));
  });

  await import("@/lib/env");
  return avisos;
}

beforeEach(() => {
  vi.resetModules();
  ambienteMinimo();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("aviso de chave de IA no boot", () => {
  it("sem a chave, nomeia a variável do provedor padrão", async () => {
    const aviso = (await avisosDoBoot()).find((texto) => texto.includes(AVISO));
    expect(aviso).toContain("OPENAI_API_KEY");
  });

  it("com a chave do provedor em vigor, não avisa", async () => {
    vi.stubEnv("OPENAI_API_KEY", "openai-teste");
    expect((await avisosDoBoot()).some((texto) => texto.includes(AVISO))).toBe(false);
  });

  it("chave de outro provedor não serve: AI_PROVIDER decide qual falta", async () => {
    vi.stubEnv("OPENAI_API_KEY", "openai-teste");
    vi.stubEnv("AI_PROVIDER", "openrouter");
    const aviso = (await avisosDoBoot()).find((texto) => texto.includes(AVISO));
    expect(aviso).toContain("OPENROUTER_API_KEY");
  });
});
