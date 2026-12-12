import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ escrita: vi.fn(), ligada: true }));
vi.mock("@/lib/auth/requirePlatformAdmin", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth/requirePlatformAdmin")>()),
  requirePlatformAdminEscrita: h.escrita,
}));
vi.mock("@/lib/instalacao/modulos", () => ({ moduloLigado: async () => h.ligada }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/impersonate/support", () => ({ requireSupportWrite: async () => null }));

import { EscritaDePlatformAdminNegada } from "@/lib/auth/requirePlatformAdmin";

import { PATCH } from "./route";

const salvar = (corpo: unknown) =>
  PATCH(new NextRequest("http://localhost/api/v1/admin/cobranca/regua", { method: "PATCH", body: JSON.stringify(corpo), headers: { "content-type": "application/json" } }));

beforeEach(() => {
  vi.clearAllMocks();
  h.ligada = true;
  h.escrita.mockResolvedValue({ user: { id: "dono" }, platformAdmin: { scope: "full" } });
});

describe("régua da cobrança", () => {
  it("uma aba antiga que envia cinco dias recebe a tolerância atual", async () => {
    const res = await salvar({ tolerancia_dias: 5 });
    expect((await res.json()).data).toEqual({ tolerancia_dias: 5 });
  });

  it.each([4, 7, 31, 7.5, "5"])("recusa %j como prazo de renovação", async (valor) => {
    expect((await salvar({ tolerancia_dias: valor })).status).toBe(422);
  });

  it("chave desligada: 404", async () => {
    h.ligada = false;
    expect((await salvar({ tolerancia_dias: 10 })).status).toBe(404);
  });

  it("acesso só de leitura: 403", async () => {
    h.escrita.mockRejectedValueOnce(new EscritaDePlatformAdminNegada("forbidden_scope", "somente leitura"));
    expect((await salvar({ tolerancia_dias: 10 })).status).toBe(403);
  });
});
