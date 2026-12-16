import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const { criarFunil, criarAgente, criarAutomacao } = vi.hoisted(() => ({
  criarFunil: vi.fn(),
  criarAgente: vi.fn(),
  criarAutomacao: vi.fn(),
}));
const FUNIL = { acao: "criar_funil", dados: { name: "Pós-venda", description: null } };
let gravada: { acao: string; dados: Record<string, unknown> } = FUNIL;
let papelOk = true;
/** A linha como o banco a devolve no compare-and-set: `null` = usada, expirada ou de outro. */
let disponivel = true;
const filtros: unknown[][] = [];
const atualizacoes: unknown[] = [];

vi.mock("@/app/api/v1/pipelines/route", () => ({ POST: criarFunil }));
vi.mock("@/app/api/v1/ai/agents/route", () => ({ POST: criarAgente }));
vi.mock("@/app/api/v1/automation-rules/route", () => ({ POST: criarAutomacao }));
vi.mock("@/lib/impersonate/support", () => ({ requireSupportWrite: async () => null }));
vi.mock("@/lib/audit", () => ({ audit: vi.fn() }));
vi.mock("@/lib/auth/require-role", () => ({
  requireRole: async (min: string) => {
    expect(min).toBe("manager");
    return papelOk
      ? { ok: true, user: { id: "u1", idioma: "pt-BR" }, org: { orgId: "org1" } }
      : { ok: false, response: NextResponse.json({}, { status: 403 }) };
  },
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (tabela: string) => {
      const q: Record<string, unknown> = {
        select: () => q,
        update: (v: unknown) => {
          atualizacoes.push(v);
          return q;
        },
        eq: (...a: unknown[]) => (filtros.push(a), q),
        is: (...a: unknown[]) => (filtros.push(a), q),
        gt: (...a: unknown[]) => (filtros.push(a), q),
        maybeSingle: async () => ({
          data:
            tabela === "otis_propostas" && disponivel
              ? gravada
              : null,
          error: null,
        }),
        then: (r: (v: unknown) => void) => r({ error: null }),
      };
      return q;
    },
  }),
}));

import { POST } from "./route";

const ID = "11111111-1111-4111-8111-111111111111";
const confirmar = (corpo = {}) =>
  POST(
    new NextRequest("http://x/api", { method: "POST", body: JSON.stringify(corpo) }),
    { params: Promise.resolve({ id: ID }) },
  );

describe("confirmar a proposta do Otis", () => {
  beforeEach(() => {
    papelOk = true;
    disponivel = true;
    gravada = FUNIL;
    filtros.length = 0;
    atualizacoes.length = 0;
    criarFunil.mockReset().mockResolvedValue(NextResponse.json({}, { status: 201 }));
    criarAgente.mockReset().mockResolvedValue(NextResponse.json({}, { status: 201 }));
    criarAutomacao.mockReset().mockResolvedValue(NextResponse.json({}, { status: 201 }));
  });

  it("executa pela rota de funis o que está GRAVADO, ignorando o corpo", async () => {
    expect((await confirmar({ name: "outro nome" })).status).toBe(200);
    await expect((criarFunil.mock.calls[0]![0] as NextRequest).json()).resolves.toEqual({
      name: "Pós-venda",
      description: null,
    });
    // Amarrada à organização, ao usuário, à proposta, ao uso único e à validade.
    expect(filtros.map((f) => f[0])).toEqual(
      expect.arrayContaining(["organization_id", "user_id", "pergunta_id", "usada_em", "expira_em"]),
    );
    expect(filtros).toContainEqual(["user_id", "u1"]);
    expect(filtros).toContainEqual(["organization_id", "org1"]);
  });

  it("usada, expirada ou de outra pessoa: 409 e nada é criado", async () => {
    disponivel = false;
    expect((await confirmar()).status).toBe(409);
    expect(criarFunil).not.toHaveBeenCalled();
  });

  it("confirma agente pela rota que cria a versão de rascunho e respeita a recusa de papel", async () => {
    const dados = { name: "Triagem inicial", system_prompt: "Receba e encaminhe as solicitações comerciais." };
    gravada = { acao: "criar_agente", dados };
    criarAgente.mockResolvedValueOnce(NextResponse.json({}, { status: 403 }));
    expect((await confirmar()).status).toBe(403);
    expect(atualizacoes.at(-1)).toEqual({ usada_em: null });
    expect((await confirmar({ is_active: true })).status).toBe(200);
    await expect((criarAgente.mock.calls[1]![0] as NextRequest).json()).resolves.toEqual(dados);
    expect(criarFunil).not.toHaveBeenCalled();
  });

  it("confirma a regra pela rota normal sem mandar ativação", async () => {
    const dados = {
      name: "Marcar novo lead",
      trigger_event: "lead.created",
      actions: [{ type: "add_tag", config: { tags: ["Novo"] } }],
    };
    gravada = { acao: "criar_automacao", dados };
    expect((await confirmar({ is_active: true })).status).toBe(200);
    await expect((criarAutomacao.mock.calls[0]![0] as NextRequest).json()).resolves.toEqual({
      ...dados,
      conditions: [],
      condition_logic: "and",
      settings: {},
    });
  });

  it("papel insuficiente não consome a proposta", async () => {
    papelOk = false;
    expect((await confirmar()).status).toBe(403);
    expect(atualizacoes).toEqual([]);
    expect(criarFunil).not.toHaveBeenCalled();
  });

  it("recusa da rota devolve a proposta e repassa o motivo", async () => {
    criarFunil.mockResolvedValue(NextResponse.json({}, { status: 422 }));
    expect((await confirmar()).status).toBe(422);
    expect(atualizacoes.at(-1)).toEqual({ usada_em: null });
  });
});
