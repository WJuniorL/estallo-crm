import { afterEach, describe, expect, it, vi } from "vitest";

import { liberarSemBloqueio } from "./liberar";

const rpc = vi.fn(async () => ({ data: 2, error: null }));
const from = vi.fn(() => ({
  select: () => ({
    not: () => ({
      limit: async () => ({ data: [{ organization_id: "a" }, { organization_id: "a" }, { organization_id: "b" }], error: null }),
    }),
  }),
}));
const admin = { from, rpc } as unknown as Parameters<typeof liberarSemBloqueio>[0];

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("liberarSemBloqueio", () => {
  it("em bloquear não lê nem religa nada", async () => {
    vi.stubEnv("OTIS_COINS_ENFORCEMENT", "bloquear");
    expect(await liberarSemBloqueio(admin)).toBe(0);
    expect(from).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each(["avisar", "off"])("em %s religa uma vez por organização", async (chave) => {
    vi.stubEnv("OTIS_COINS_ENFORCEMENT", chave);
    expect(await liberarSemBloqueio(admin)).toBe(4);
    expect(rpc.mock.calls).toEqual([
      ["fn_otis_retomar", { p_org: "a" }],
      ["fn_otis_retomar", { p_org: "b" }],
    ]);
  });
});
