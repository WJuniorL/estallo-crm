/**
 * A organização vê Otis Coins, nunca o custo do provedor em dinheiro. O que se
 * mede é a RESPOSTA da rota: esconder só na tela deixaria o número na rede.
 */
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ plataforma: false, agregado: vi.fn() }));

vi.mock("@/lib/auth/require-role", () => ({
  requireRole: async () => ({
    ok: true,
    user: { id: "u1", idioma: "pt-BR", is_platform_admin: h.plataforma },
    org: { orgId: "o1", role: "admin" },
  }),
}));
vi.mock("@/lib/impersonate/support", () => ({ requireSupportWrite: async () => null }));

const DIA = {
  custo_cents: 900, coins: 50, chamadas: 3, input_tokens: 10, output_tokens: 5,
  cache_read_tokens: 0, cache_write_tokens: 0, p50_latency_ms: 1, p95_latency_ms: 2,
};
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    rpc: h.agregado,
  }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) }),
  }),
}));

const pedido = (caminho: string) => new NextRequest(`http://localhost${caminho}`);

beforeEach(() => {
  h.plataforma = false;
  h.agregado.mockReset();
  h.agregado.mockResolvedValue({
    data: { totais: { ...DIA, turnos: 1, custo_dos_turnos_cents: 900 }, dias: [], purposes: [], inbounds: {}, handoffs: {} },
    error: null,
  });
});

describe("custo de IA é da plataforma", () => {
  it("o uso de IA sai sem nenhum campo de dinheiro, e com os coins", async () => {
    const { GET } = await import("@/app/api/v1/ai/usage/route");
    const corpo = await (await GET(pedido("/api/v1/ai/usage?p_org=outra"))).text();
    expect(h.agregado).toHaveBeenCalledWith("fn_uso_de_ia", expect.objectContaining({ p_org: "o1" }));
    expect(corpo).not.toMatch(/cost|custo|900/);
    expect(JSON.parse(corpo).data.totals.coins).toBe(50);
  });

  it("quem administra a plataforma continua vendo o custo", async () => {
    h.plataforma = true;
    const { GET } = await import("@/app/api/v1/ai/usage/route");
    const { data } = await (await GET(pedido("/api/v1/ai/usage"))).json();
    expect(data.totals.cost_cents).toBe(900);
  });

  it("o orçamento em dólar é recusado à organização, na leitura e na escrita", async () => {
    const { GET, PATCH } = await import("@/app/api/v1/ai/budget/route");
    expect((await GET(pedido("/api/v1/ai/budget"))).status).toBe(403);
    expect((await PATCH(pedido("/api/v1/ai/budget"))).status).toBe(403);
  });
});
