/**
 * GET /api/v1/ai/runs — a linha chega à tela com o nome do ponto e o que fazer,
 * sem fornecedor, modelo nem mensagem crua.
 */
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PONTO_POR_ID } from "@/lib/ai/pontos/registro";
import { requireRole } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";

import { GET } from "./route";

vi.mock("@/lib/auth/require-role", () => ({ requireRole: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

const ORG = "22222222-2222-4222-8222-222222222222";

function linha(over: Record<string, unknown>) {
  return {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    purpose: "sentiment_classify",
    provider: "anthropic",
    model: "anthropic/claude-haiku-4-5",
    status: "ok",
    error_code: null,
    error_message: null,
    http_status: null,
    origem_da_escolha: null,
    input_tokens: 10,
    output_tokens: 2,
    cost_cents: 0.01,
    latency_ms: 300,
    created_at: "2026-09-23T12:00:00Z",
    ...over,
  };
}

let filtros: Array<[string, unknown]>;
let linhas: ReturnType<typeof linha>[];

beforeEach(() => {
  filtros = [];
  linhas = [];
  vi.mocked(requireRole).mockResolvedValue({
    ok: true,
    user: { id: "u", idioma: "pt-BR" },
    org: { orgId: ORG, role: "manager" },
  } as unknown as Awaited<ReturnType<typeof requireRole>>);
  const chain = {
    select: () => chain,
    order: () => chain,
    limit: () => chain,
    eq: (coluna: string, valor: unknown) => {
      filtros.push([coluna, valor]);
      return chain;
    },
    then: (resolve: (r: unknown) => unknown) => resolve({ data: linhas, error: null }),
  };
  vi.mocked(createClient).mockResolvedValue({
    from: (tabela: string) => {
      expect(tabela).toBe("llm_calls");
      return chain;
    },
  } as unknown as Awaited<ReturnType<typeof createClient>>);
});

async function pedir(query = "") {
  const res = await GET(new NextRequest(`http://localhost/api/v1/ai/runs${query}`));
  return { status: res.status, corpo: await res.json() };
}

describe("GET /api/v1/ai/runs", () => {
  it("a organização é a da sessão, e ?provider= não filtra nada", async () => {
    const { status } = await pedir("?provider=anthropic");
    expect(status).toBe(200);
    expect(filtros).toContainEqual(["organization_id", ORG]);
    expect(filtros.some(([coluna]) => coluna === "provider")).toBe(false);
  });

  it("nenhuma linha leva nome de fornecedor, rótulo dele ou origem da escolha", async () => {
    linhas = [linha({})];
    const { corpo } = await pedir();
    const e = corpo.data.execucoes[0];
    expect(e).not.toHaveProperty("provedorRotulo");
    expect(e).not.toHaveProperty("porQueEsteModelo");
    expect(e).not.toHaveProperty("origem_da_escolha");
  });

  it("o ponto desconhecido sai como está, e o conhecido com nome de gente", async () => {
    linhas = [linha({ purpose: "ponto_que_ninguem_conhece" }), linha({ purpose: "intent_router" })];
    const { corpo } = await pedir();
    const [estranho, conhecido] = corpo.data.execucoes;
    expect(estranho.pontoRotulo).toBe("ponto_que_ninguem_conhece");
    expect(conhecido.pontoRotulo).toBe(PONTO_POR_ID.get("intent_router")?.rotulo);
  });

  it("a falha diz a consequência e o que fazer; a reserva econômica não afirma consequência", async () => {
    linhas = [
      linha({ status: "erro", error_code: "credencial_recusada" }),
      linha({
        status: "erro",
        error_code: "provedor_indisponivel",
        origem_da_escolha: "economico_coberto_pela_reserva",
      }),
    ];
    const { corpo } = await pedir();
    const [falha, coberta] = corpo.data.execucoes;
    expect(falha.consequencia).toBe(PONTO_POR_ID.get("sentiment_classify")?.sintomaDeFalha);
    expect(falha.oQueFazer).not.toBeNull();
    expect(coberta.consequencia, "a mesma chamada se repetiu no modelo de antes").toBeNull();
    expect(corpo.data.resumo.erros).toBe(2);
  });
});
