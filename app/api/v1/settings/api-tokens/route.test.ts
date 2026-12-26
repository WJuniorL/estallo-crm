import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const ORG = "11111111-1111-4111-8111-111111111111";
const filtros: unknown[][] = [];
const requireRole = vi.fn();
const createAdminClient = vi.fn();

vi.mock("@/lib/auth/require-role", () => ({ requireRole }));
vi.mock("@/lib/impersonate/support", () => ({ requireSupportWrite: vi.fn() }));
vi.mock("@/lib/audit", () => ({ audit: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient }));
// Pela RLS a lista levava 7,4 s: a leitura não pode voltar para o cliente da sessão.
vi.mock("@/lib/supabase/server", () => ({
  createClient: () => {
    throw new Error("a lista não passa pela RLS");
  },
}));

const { GET } = await import("./route");
const pedir = () => GET(new NextRequest("http://localhost/api/v1/settings/api-tokens"));

beforeEach(() => {
  filtros.length = 0;
  vi.clearAllMocks();
  const consulta = {
    select: () => consulta,
    eq: (...a: unknown[]) => (filtros.push(["eq", ...a]), consulta),
    not: (...a: unknown[]) => (filtros.push(["not", ...a]), consulta),
    order: async () => ({ data: [{ id: "t1" }], error: null }),
  };
  createAdminClient.mockReturnValue({ from: () => consulta });
});

describe("GET /api/v1/settings/api-tokens", () => {
  it("lê só a empresa da sessão, sem as chaves dos agentes", async () => {
    requireRole.mockResolvedValue({ ok: true, user: { id: "u" }, org: { orgId: ORG } });
    const res = await pedir();
    expect(res.status).toBe(200);
    expect((await res.json()).data).toEqual([{ id: "t1" }]);
    expect(filtros).toEqual([
      ["eq", "organization_id", ORG],
      ["not", "name", "like", "agent-run:%"],
    ]);
  });

  it("sem papel de administrador, não chega ao banco", async () => {
    requireRole.mockResolvedValue({ ok: false, response: new Response(null, { status: 403 }) });
    expect((await pedir()).status).toBe(403);
    expect(createAdminClient).not.toHaveBeenCalled();
  });
});
