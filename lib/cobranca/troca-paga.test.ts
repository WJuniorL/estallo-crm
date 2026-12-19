import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  argumentos,
  bancoFalso,
  operacao,
  type BancoFalso,
  type Cadeia,
  type Resposta,
} from "@/tests/helpers/banco-falso-da-cobranca";

const h = vi.hoisted(() => ({ modo: "producao" as "teste" | "producao" | null }));
vi.mock("@/lib/cobranca/provedores", () => ({
  modoDoProvedor: async () => h.modo,
  adaptadorStripe: () => ({}),
}));
vi.mock("@/lib/cobranca/url", () => ({
  urlDoPainelDaEmpresa: () => "https://crm.exemplo.com/cobranca/volta?para=painel",
}));

import { ErroDoProvedor } from "@/lib/cobranca/provedores/contrato";

import { abrirCheckoutDaTroca, type PedidoDeTroca } from "./troca-paga";

const ORG = "eeeeeeee-0000-4000-8000-0000000000aa";
const AGORA = new Date("2026-10-10T12:00:00Z");
const PEDIDO: PedidoDeTroca = {
  orgId: ORG,
  quem: { email: "admin@exemplo.com", is_platform_admin: false },
  origem: { id: "p-basico", nome: "Essencial", precoCents: 4990, intervalo: "mes" },
  destino: { id: "p-pro", nome: "Profissional", precoCents: 9990, intervalo: "mes" },
  diferencaCents: 3468,
  chaveIdempotencia: "chave-1",
};

let m: {
  aberta: Record<string, unknown> | null;
  assinatura: Record<string, unknown> | null;
  insercao: Resposta;
};
let banco: BancoFalso;
const stripe = {
  lerRecarga: vi.fn(),
  expirarSessao: vi.fn(),
  garantirCliente: vi.fn(),
  iniciarTrocaDePlano: vi.fn(),
};
const chamar = (p: PedidoDeTroca = PEDIDO) =>
  abrirCheckoutDaTroca(banco.cliente as never, p, { stripe: stripe as never, agora: () => AGORA });
const escritas = () =>
  banco.cadeias.filter((c) => c.tabela === "cobranca_trocas_de_plano" && operacao(c) !== "select");

function responder(c: Cadeia): Resposta {
  if (c.tabela === "cobranca_trocas_de_plano") {
    const op = operacao(c);
    if (op === "insert") return m.insercao;
    if (op === "select") return { data: m.aberta };
    return { data: { id: "linha-nova" } };
  }
  if (c.tabela === "organizations")
    return { data: { legal_name: "Elvis LTDA", display_name: "Elvis" } };
  if (c.tabela === "cobranca_assinaturas") return { data: m.assinatura };
  return {};
}

beforeEach(() => {
  vi.clearAllMocks();
  h.modo = "producao";
  m = {
    aberta: null,
    assinatura: { provedor: null, provedor_cliente_id: null },
    insercao: { data: { id: "linha-nova" } },
  };
  banco = bancoFalso(responder);
  stripe.garantirCliente.mockResolvedValue("cus_novo");
  stripe.iniciarTrocaDePlano.mockResolvedValue({
    url: "https://checkout.stripe.com/c/pay/cs_1",
    sessaoId: "cs_1",
    expiraEm: new Date("2026-10-11T12:00:00Z"),
  });
  stripe.expirarSessao.mockResolvedValue(undefined);
});

describe("abrirCheckoutDaTroca", () => {
  it("⭐ reserva, cria a sessão da DIFERENÇA e grava o link — e o plano da empresa não é tocado", async () => {
    expect(await chamar()).toEqual({
      ok: true,
      url: "https://checkout.stripe.com/c/pay/cs_1",
      diferencaCents: 3468,
    });
    expect(stripe.garantirCliente).toHaveBeenCalledWith({
      id: ORG,
      nome: "Elvis LTDA",
      email: "admin@exemplo.com",
    });
    expect(stripe.iniciarTrocaDePlano).toHaveBeenCalledWith(
      expect.objectContaining({
        clienteRef: "cus_novo",
        valorCents: 3468,
        chaveIdempotencia: "chave-1",
      }),
    );
    expect(argumentos(escritas()[0]!, "insert")?.[0]).toMatchObject({
      organization_id: ORG,
      plano_destino_id: "p-pro",
      valor_cents: 3468,
    });
    expect(argumentos(escritas()[1]!, "update")?.[0]).toMatchObject({
      sessao_id: "cs_1",
      url: "https://checkout.stripe.com/c/pay/cs_1",
    });
    expect(
      banco.cadeias.some((c) => c.tabela === "cobranca_assinaturas" && operacao(c) !== "select"),
    ).toBe(false);
  });

  it("cliente já conhecido na assinatura (Stripe): usa a id dele", async () => {
    m.assinatura = { provedor: "stripe", provedor_cliente_id: "cus_antigo" };
    await chamar();
    expect(stripe.garantirCliente).not.toHaveBeenCalled();
    expect(stripe.iniciarTrocaDePlano).toHaveBeenCalledWith(
      expect.objectContaining({ clienteRef: "cus_antigo" }),
    );
  });

  it("sem provedor conectado: 409, e nada é gravado", async () => {
    h.modo = null;
    expect(await chamar()).toMatchObject({
      ok: false,
      status: 409,
      code: "provedor_nao_conectado",
    });
    expect(escritas()).toEqual([]);
  });

  it("chave de TESTE: só o administrador da plataforma troca (a troca não custa nada de verdade)", async () => {
    h.modo = "teste";
    expect(await chamar()).toMatchObject({ ok: false, status: 403, code: "troca_indisponivel" });
    expect(stripe.iniciarTrocaDePlano).not.toHaveBeenCalled();
  });

  it("⭐ o link aberto da MESMA troca é devolvido de novo, sem criar outra sessão", async () => {
    m.aberta = {
      id: "l1",
      plano_destino_id: "p-pro",
      valor_cents: 3468,
      sessao_id: "cs_0",
      url: "https://pagar/cs_0",
      expira_em: "2026-10-11T00:00:00Z",
    };
    stripe.lerRecarga.mockResolvedValue({ status: "open" });
    expect(await chamar()).toEqual({ ok: true, url: "https://pagar/cs_0", diferencaCents: 3468 });
    expect(stripe.iniciarTrocaDePlano).not.toHaveBeenCalled();
    expect(escritas()).toEqual([]);
  });

  it("⭐ troca DIFERENTE: a sessão antiga morre na Stripe e sai de `aberta` antes da nova nascer", async () => {
    m.aberta = {
      id: "l1",
      plano_destino_id: "p-escala",
      valor_cents: 9999,
      sessao_id: "cs_0",
      url: "https://pagar/cs_0",
      expira_em: "2026-10-11T00:00:00Z",
    };
    expect(await chamar()).toMatchObject({
      ok: true,
      url: "https://checkout.stripe.com/c/pay/cs_1",
    });
    expect(stripe.expirarSessao).toHaveBeenCalledWith("cs_0");
    expect(argumentos(escritas()[0]!, "update")?.[0]).toEqual({ estado: "expirada" });
  });

  it("⭐ a Stripe recusa expirar (a sessão antiga já foi paga): não cria outra e diz que está confirmando", async () => {
    m.aberta = {
      id: "l1",
      plano_destino_id: "p-escala",
      valor_cents: 9999,
      sessao_id: "cs_0",
      url: "https://pagar/cs_0",
      expira_em: "2026-10-11T00:00:00Z",
    };
    stripe.expirarSessao.mockRejectedValue(new ErroDoProvedor(400, "resource_invalid", false));
    expect(await chamar()).toMatchObject({
      ok: false,
      status: 409,
      code: "pagamento_em_confirmacao",
    });
    expect(stripe.iniciarTrocaDePlano).not.toHaveBeenCalled();
  });

  it("reserva viva de outro clique (sem link ainda): 409 checkout_em_preparo", async () => {
    m.aberta = {
      id: "l1",
      plano_destino_id: "p-pro",
      valor_cents: 3468,
      sessao_id: null,
      url: null,
      expira_em: "2026-10-10T12:01:00Z",
    };
    expect(await chamar()).toMatchObject({ ok: false, status: 409, code: "checkout_em_preparo" });
    expect(stripe.iniciarTrocaDePlano).not.toHaveBeenCalled();
  });

  it("dois cliques juntos: o índice único recusa a segunda reserva (23505) e vira checkout_em_preparo", async () => {
    m.insercao = { data: null, error: { code: "23505", message: "dup" } };
    expect(await chamar()).toMatchObject({ ok: false, status: 409, code: "checkout_em_preparo" });
  });

  it("⭐ a Stripe falha ao criar a sessão: a reserva sai de `aberta` (a próxima tentativa não espera o prazo)", async () => {
    stripe.iniciarTrocaDePlano.mockRejectedValue(new ErroDoProvedor(503, "api_error", true));
    expect(await chamar()).toMatchObject({ ok: false, status: 503, code: "provedor_indisponivel" });
    const ultima = escritas().at(-1)!;
    expect(argumentos(ultima, "update")?.[0]).toEqual({ estado: "expirada" });
  });
});
