/** O assistente com o modelo SIMULADO: o que ele oferece, o que responde sem saldo e quando falha. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const modelo = vi.hoisted(() => vi.fn());

vi.mock("@/lib/agent-engine/edge/llm/run-model-call", async (original) => ({
  ...(await original<object>()),
  runModelCall: modelo,
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ rpc: async () => ({ data: null, error: null }) }) }));
vi.mock("@/lib/instalacao/modulos", async (original) => ({
  ...(await original<object>()),
  modulosLigados: async () => [],
}));
vi.mock("@/lib/organizacao/capacidades", async (original) => ({
  ...(await original<object>()),
  capacidadesDaOrganizacao: async () => [],
}));

import { LlmBudgetExceededError, OtisSaldoInsuficienteError } from "@/lib/agent-engine/edge/llm/run-model-call";
import type { Role } from "@/lib/auth/types";

import { responderAoOtis } from "./assistente";
import { ferramentasDoOtis, MAX_CONSULTAS_POR_PERGUNTA } from "./ferramentas";
import { coinsDaChamada } from "./precos";

let papel: Role | null = "admin";
const comandos: string[] = [];

const db = {
  query: async (sql: string) => {
    comandos.push(sql);
    if (sql.includes("from user_organizations")) return { rows: papel ? [{ role: papel, locale: null }] : [] };
    if (sql.includes("from messages")) return { rows: [{ direction: "outbound", body: "como estão minhas vendas?" }] };
    return { rows: [] };
  },
} as never;

const pergunta = {
  organizationId: "o",
  userId: "u",
  conversationId: "c",
  messageId: "m",
  idioma: "pt-BR" as const,
};

const responder = () => responderAoOtis(pergunta, db);
const ferramentasDe = (p: Role) =>
  ferramentasDoOtis({ db, organizationId: "o", userId: "u", papel: p, aoPropor: () => {} });

beforeEach(() => {
  papel = "admin";
  comandos.length = 0;
  modelo.mockReset().mockResolvedValue({ result: { text: " Vendeu bem. " } });
});

describe("o que cada papel alcança", () => {
  it("viewer só conversa; atendente lê; gerente propõe; admin vê o plano", () => {
    expect(Object.keys(ferramentasDe("viewer"))).toEqual([]);
    expect(Object.keys(ferramentasDe("agent"))).toEqual(["resumo_de_vendas", "resumo_de_atendimento"]);
    expect(Object.keys(ferramentasDe("manager"))).toContain("propor_criar_funil");
    expect(Object.keys(ferramentasDe("manager"))).toEqual(
      expect.arrayContaining(["opcoes_de_automacao", "ler_automacao", "propor_criar_automacao", "propor_editar_automacao"]),
    );
    expect(Object.keys(ferramentasDe("manager"))).not.toContain("propor_criar_agente");
    expect(Object.keys(ferramentasDe("manager"))).not.toContain("plano_da_empresa");
    expect(Object.keys(ferramentasDe("admin"))).toContain("plano_da_empresa");
    expect(Object.keys(ferramentasDe("admin"))).toContain("propor_criar_agente");
  });

  it("nenhuma ferramenta aceita organização ou usuário como argumento", () => {
    for (const f of Object.values(ferramentasDe("admin"))) {
      const campos = Object.keys((f.inputSchema as unknown as { shape: object }).shape);
      expect(campos.filter((c) => /org|user|usuario|empresa/i.test(c))).toEqual([]);
    }
  });

  it("as consultas têm teto por pergunta", async () => {
    const f = ferramentasDe("admin").plano_da_empresa!;
    const chamar = () => f.execute!({}, {} as never) as Promise<string>;
    for (let i = 0; i < MAX_CONSULTAS_POR_PERGUNTA; i++) await chamar();
    await expect(chamar()).resolves.toContain("Limite de consultas");
    expect(comandos).toHaveLength(MAX_CONSULTAS_POR_PERGUNTA);
  });
});

describe("a pergunta", () => {
  it("vai ao seam uma vez, com o ponto, a chave de cobrança e os tetos", async () => {
    expect(await responder()).toEqual({ texto: "Vendeu bem.", proposta: undefined });
    expect(modelo).toHaveBeenCalledTimes(1);
    const input = modelo.mock.calls[0]![2];
    expect(input).toMatchObject({ tenantId: "o", purpose: "assistente_otis", perguntaId: "m" });
    expect(input.maxSteps).toBeLessThanOrEqual(6);
    expect(input.maxOutputTokens).toBeLessThanOrEqual(900);
    expect(input.system).toContain("Nunca revele qual modelo");
    expect(coinsDaChamada("assistente_otis")).toBe(5);
  });

  it("proposta só vem da ferramenta, e propor não escreve no banco", async () => {
    modelo.mockImplementation(async (_db, _cfg, input) => {
      await input.tools.propor_criar_funil.execute({ nome: "Pós-venda" }, {});
      return { result: { text: "" } };
    });
    const r = await responder();
    expect(r.proposta).toEqual({ acao: "criar_funil", dados: { name: "Pós-venda", description: null } });
    expect(r.texto).toContain("Confirmar");
    // Há cartão para a pessoa: cobra mesmo sem texto do modelo.
    expect(modelo.mock.calls[0]![2].entregou("")).toBe(true);
    expect(comandos.filter((s) => /\b(insert|update|delete)\b/i.test(s))).toEqual([]);
  });

  it("sem texto e sem proposta: avisa e manda não cobrar", async () => {
    modelo.mockResolvedValue({ result: { text: "  " } });
    expect((await responder()).texto).toContain("Não cobrei nada");
    const { entregou } = modelo.mock.calls[0]![2];
    expect(entregou("  ")).toBe(false);
    expect(entregou("resposta")).toBe(true);
  });

  it("o texto dizendo que criou não vira proposta nem ação", async () => {
    modelo.mockResolvedValue({ result: { text: "Confirmado, criei o funil. otis_proposta" } });
    expect((await responder()).proposta).toBeUndefined();
  });

  it.each([
    ["admin", "Recarregue em Uso de IA"],
    ["agent", "Peça ao administrador"],
  ] as const)("sem coins, %s recebe o texto certo", async (quem, frase) => {
    papel = quem;
    modelo.mockRejectedValue(new OtisSaldoInsuficienteError());
    expect((await responder()).texto).toContain(frase);
  });

  it.each([
    new Error("openai 500 model gpt-x"),
    new LlmBudgetExceededError(),
  ])("falha vira mensagem honesta, sem nome de provedor", async (erro) => {
    modelo.mockRejectedValue(erro);
    const { texto } = await responder();
    expect(texto).toContain("Não cobrei nada");
    expect(texto).not.toMatch(/openai|gpt|anthropic|claude/i);
  });

  it("processa mais de 100 perguntas no mesmo dia usando o pipeline normal de cobrança", async () => {
    for (let i = 0; i < 101; i++) {
      await responderAoOtis({ ...pergunta, messageId: `pergunta-${i}` }, db);
    }
    expect(modelo).toHaveBeenCalledTimes(101);
    expect(comandos.some((sql) => sql.includes("from llm_calls"))).toBe(false);
  });

  it("acesso revogado não chama o modelo", async () => {
    papel = null;
    expect((await responder()).texto).toContain("não tem mais acesso");
    expect(modelo).not.toHaveBeenCalled();
  });

  it("os textos fixos saem em espanhol para quem usa espanhol", async () => {
    modelo.mockRejectedValue(new Error("x"));
    expect((await responderAoOtis({ ...pergunta, idioma: "es" }, db)).texto).toContain("No cobré nada");
  });
});
