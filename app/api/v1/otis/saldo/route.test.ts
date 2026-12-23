import { NextResponse } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  papel: vi.fn(),
  linha: { current: null as unknown },
  erro: { current: null as unknown },
  filtros: [] as Array<[string, unknown]>,
}));
vi.mock("@/lib/auth/require-role", () => ({ requireRole: h.papel }));
vi.mock("@/lib/logger", () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: () => ({
      select: () => ({
        eq: (coluna: string, valor: unknown) => {
          h.filtros.push([coluna, valor]);
          return { maybeSingle: async () => ({ data: h.linha.current, error: h.erro.current }) };
        },
      }),
    }),
  }),
}));

import { GET } from "./route";

const ORG = "ffffffff-0000-4000-8000-000000000001";

beforeEach(() => {
  vi.clearAllMocks();
  h.filtros.length = 0;
  h.linha.current = { franquia_coins: 1800, recarga_coins: 540, franquia_concedida: 5000 };
  h.erro.current = null;
  h.papel.mockResolvedValue({ ok: true, user: { id: "u1" }, org: { orgId: ORG } });
});

it("exige gerente e devolve a soma da franquia com a recarga, da organização da sessão", async () => {
  const res = await GET();
  expect(h.papel).toHaveBeenCalledWith("manager", expect.anything());
  expect(h.filtros).toEqual([["organization_id", ORG]]);
  const corpo = (await res.json()) as { data: { saldo: { total: number; franquia_concedida: number } } };
  expect(corpo.data.saldo).toEqual({ total: 2340, franquia_concedida: 5000 });
});

it("a recusa do requireRole sai como veio e nada é lido", async () => {
  h.papel.mockResolvedValue({ ok: false, response: NextResponse.json({}, { status: 403 }) });
  expect((await GET()).status).toBe(403);
  expect(h.filtros).toEqual([]);
});

it("organização isenta (sem linha) e leitura com erro devolvem saldo nulo, não um número inventado", async () => {
  h.linha.current = null;
  expect(((await (await GET()).json()) as { data: { saldo: unknown } }).data.saldo).toBeNull();
  h.linha.current = null;
  h.erro.current = { message: "boom" };
  expect(((await (await GET()).json()) as { data: { saldo: unknown } }).data.saldo).toBeNull();
});
