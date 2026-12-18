import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  papel: vi.fn(),
  trocar: vi.fn(),
  checkout: vi.fn(),
  audit: vi.fn(),
  taxaOk: true,
}));
vi.mock("@/lib/auth/require-role", () => ({ requireRole: h.papel }));
vi.mock("@/lib/instalacao/modulos", () => ({ moduloLigado: async () => true }));
vi.mock("@/lib/ai/dispatcher/rate-limit", () => ({
  checkRateLimit: async () => ({ allowed: h.taxaOk }),
}));
vi.mock("@/lib/cobranca/troca", () => ({ trocarPlanoDaOrg: h.trocar }));
vi.mock("@/lib/cobranca/troca-paga", () => ({ abrirCheckoutDaTroca: h.checkout }));
vi.mock("@/lib/audit", () => ({ audit: h.audit }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/impersonate/support", () => ({ requireSupportWrite: async () => null }));

import { POST } from "./route";

const ORG = "13131313-0000-4000-8000-000000000001";
const PLANO = "13131313-0000-4000-8000-0000000000aa";
const trocar = (corpo: unknown) =>
  POST(
    new NextRequest("http://localhost/api/v1/cobranca/assinatura/plano", {
      method: "POST",
      body: JSON.stringify(corpo),
      headers: { "content-type": "application/json" },
    }),
  );

beforeEach(() => {
  vi.clearAllMocks();
  h.taxaOk = true;
  h.papel.mockResolvedValue({ ok: true, user: { id: "admin-1" }, org: { orgId: ORG } });
});

describe("trocar de plano pela empresa", () => {
  it("acima de 10 por minuto da mesma empresa: 429 e a troca nem começa", async () => {
    h.taxaOk = false;
    expect((await trocar({ plano_id: PLANO })).status).toBe(429);
    expect(h.trocar).not.toHaveBeenCalled();
  });

  it("⭐ agenda para a próxima cobrança paga, diz a partir de quando, e audita com quem clicou", async () => {
    h.trocar.mockResolvedValue({
      ok: true,
      changed: true,
      quando: "agendado",
      planoId: "atual",
      planoAgendadoId: PLANO,
      valeAPartirDe: "2026-11-01T00:00:00.000Z",
      de: "atual",
    });
    expect((await (await trocar({ plano_id: PLANO })).json()).data).toEqual({
      changed: true,
      quando: "agendado",
      plano_id: "atual",
      plano_agendado_id: PLANO,
      vale_a_partir_de: "2026-11-01T00:00:00.000Z",
    });
    expect(h.trocar).toHaveBeenCalledWith({}, ORG, PLANO);
    expect(h.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "cobranca.plano_trocado",
        actorUserId: "admin-1",
        organizationId: ORG,
        metadata: { de: "atual", para: PLANO, quando: "agendado" },
      }),
    );
  });

  it("a recusa chega com o código e o que remover", async () => {
    h.trocar.mockResolvedValue({
      ok: false,
      status: 409,
      code: "plan_limit_reached",
      message: "O uso atual não cabe no plano escolhido.",
      details: { excedente: { assentos: 2 } },
    });
    const res = await trocar({ plano_id: PLANO });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatchObject({
      code: "plan_limit_reached",
      details: { excedente: { assentos: 2 } },
    });
    expect(h.audit).not.toHaveBeenCalled();
  });

  const PAGAR = {
    ok: true,
    changed: false,
    quando: "pagamento",
    planoId: "atual",
    planoAgendadoId: null,
    valeAPartirDe: null,
    de: "atual",
    pagamento: {
      origem: { id: "atual", nome: "Essencial", preco_cents: 4990, intervalo: "mes" },
      destino: { id: PLANO, nome: "Escala", preco_cents: 9990, intervalo: "mes" },
      diferencaCents: 3468,
    },
  };

  it("⭐ subir de plano devolve o link do pagamento da diferença e NÃO troca nada", async () => {
    h.trocar.mockResolvedValue(PAGAR);
    h.checkout.mockResolvedValue({
      ok: true,
      url: "https://pagar.exemplo/cs_1",
      diferencaCents: 3468,
    });
    const res = await POST(
      new NextRequest("http://localhost/api/v1/cobranca/assinatura/plano", {
        method: "POST",
        body: JSON.stringify({ plano_id: PLANO }),
        headers: {
          "content-type": "application/json",
          "idempotency-key": "13131313-0000-4000-8000-0000000000bb",
        },
      }),
    );
    expect((await res.json()).data).toEqual({
      changed: false,
      quando: "pagamento",
      url: "https://pagar.exemplo/cs_1",
      diferenca_cents: 3468,
      plano_id: "atual",
      plano_agendado_id: null,
      vale_a_partir_de: null,
    });
    expect(h.checkout).toHaveBeenCalledWith(
      {},
      expect.objectContaining({
        orgId: ORG,
        diferencaCents: 3468,
        chaveIdempotencia: "13131313-0000-4000-8000-0000000000bb",
      }),
    );
    expect(h.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "cobranca.troca_paga_iniciada",
        metadata: { de: "atual", para: PLANO, valor_cents: 3468 },
      }),
    );
    expect(h.audit).not.toHaveBeenCalledWith(
      expect.objectContaining({ action: "cobranca.plano_trocado" }),
    );
  });

  it("o checkout que não abre chega como recusa, sem auditar", async () => {
    h.trocar.mockResolvedValue(PAGAR);
    h.checkout.mockResolvedValue({
      ok: false,
      status: 409,
      code: "pagamento_em_confirmacao",
      message: "Aguarde.",
    });
    const res = await trocar({ plano_id: PLANO });
    expect(res.status).toBe(409);
    expect((await res.json()).error.code).toBe("pagamento_em_confirmacao");
    expect(h.audit).not.toHaveBeenCalled();
  });

  it("Idempotency-Key que não é UUID: 400 antes de abrir o checkout", async () => {
    h.trocar.mockResolvedValue(PAGAR);
    const res = await POST(
      new NextRequest("http://localhost/api/v1/cobranca/assinatura/plano", {
        method: "POST",
        body: JSON.stringify({ plano_id: PLANO }),
        headers: { "content-type": "application/json", "idempotency-key": "x" },
      }),
    );
    expect(res.status).toBe(400);
    expect(h.checkout).not.toHaveBeenCalled();
  });

  it("corpo sem plano: 400", async () => {
    expect((await trocar({})).status).toBe(400);
    expect(h.trocar).not.toHaveBeenCalled();
  });
});
