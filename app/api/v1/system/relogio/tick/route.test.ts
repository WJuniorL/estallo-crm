import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const tick = vi.fn(async () => ({ mexeu: false, tarefas: [] }));
const plataforma = vi.fn();
vi.mock("@/lib/relogio/executar", () => ({ executarTickDoRelogio: () => tick() }));
vi.mock("@/lib/impersonate/support", () => ({ requireSupportWrite: vi.fn(async () => null) }));
vi.mock("@/lib/auth/requirePlatformAdmin", () => ({
  requirePlatformAdminEscrita: () => plataforma(),
}));
vi.mock("@/lib/auth/server", () => ({ loadAuthUser: vi.fn(async () => null) }));
vi.mock("@/lib/audit", () => ({ audit: vi.fn() }));
vi.mock("@/lib/env", () => ({
  env: { INTERNAL_SECRET: "segredo-interno", INTERNAL_CRON_SECRET: "segredo-do-cron" },
}));

const { POST } = await import("./route");
const chamar = (headers?: HeadersInit) =>
  POST(new NextRequest("http://localhost/api/v1/system/relogio/tick", { method: "POST", headers }));

beforeEach(() => vi.clearAllMocks());

describe("batida do relógio roda tarefas de todas as empresas", () => {
  it("recusa quem não é administrador da plataforma, sem rodar nada", async () => {
    plataforma.mockRejectedValue(new Error("forbidden"));
    expect((await chamar()).status).toBe(403);
    expect((await chamar({ authorization: "Bearer errado" })).status).toBe(403);
    expect(tick).not.toHaveBeenCalled();
  });

  it("aceita o segredo e o administrador da plataforma", async () => {
    plataforma.mockRejectedValue(new Error("forbidden"));
    expect((await chamar({ authorization: "Bearer segredo-do-cron" })).status).toBe(200);
    plataforma.mockResolvedValue(undefined);
    expect((await chamar()).status).toBe(200);
    expect(tick).toHaveBeenCalledTimes(2);
  });
});
