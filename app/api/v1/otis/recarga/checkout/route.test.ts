import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { argumentos, bancoFalso, operacao, type BancoFalso, type Cadeia, type Resposta } from "@/tests/helpers/banco-falso-da-cobranca";

const h = vi.hoisted(() => ({
  papel: vi.fn(),
  modo: "teste" as string | null,
  ad: { lerRecarga: vi.fn(), garantirCliente: vi.fn(), iniciarRecarga: vi.fn() },
  taxaOk: true,
  audit: vi.fn(),
  banco: undefined as unknown as BancoFalso,
}));
vi.mock("@/lib/auth/require-role", () => ({ requireRole: h.papel }));
vi.mock("@/lib/instalacao/modulos", () => ({ moduloLigado: async () => true }));
vi.mock("@/lib/cobranca/provedores", () => ({ adaptadorStripe: () => h.ad, modoDoProvedor: async () => h.modo }));
vi.mock("@/lib/audit", () => ({ audit: h.audit }));
vi.mock("@/lib/logger", () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.banco.cliente }));
vi.mock("@/lib/impersonate/support", () => ({ requireSupportWrite: async () => null }));
vi.mock("@/lib/ai/dispatcher/rate-limit", () => ({ checkRateLimit: async () => ({ allowed: h.taxaOk }) }));

import { ErroDoProvedor } from "@/lib/cobranca/provedores/contrato";

import { POST } from "./route";

const ORG = "ffffffff-0000-4000-8000-000000000001";
const CHAVE = "3f1c2d4e-0000-4000-8000-000000000001";
const URL_NOVA = "https://checkout.stripe.com/c/pay/cs_1";
interface Mundo { saldo: boolean; aberto: Record<string, unknown> | null }
let m: Mundo;

function responder(c: Cadeia): Resposta {
  if (c.tabela === "otis_saldos") return { data: m.saldo ? { organization_id: ORG } : null };
  if (c.tabela === "cobranca_assinaturas") return { data: { provedor: "stripe", provedor_cliente_id: "cus_1" } };
  if (operacao(c) === "select") return { data: m.aberto };
  return { data: { organization_id: ORG } };
}

const comprar = (corpo: unknown = { pacote: "coins_10000" }) =>
  POST(
    new NextRequest("http://localhost/api/v1/otis/recarga/checkout", {
      method: "POST",
      headers: { "Idempotency-Key": CHAVE, "content-type": "application/json" },
      body: JSON.stringify(corpo),
    }),
  );
const codigo = async (res: Response) => ((await res.json()) as { error: { code: string } }).error.code;
const escritas = () => h.banco.cadeias.filter((c) => operacao(c) !== "select");
const emUmaHora = () => new Date(Date.now() + 3_600_000).toISOString();

beforeEach(() => {
  vi.clearAllMocks();
  h.modo = "producao";
  h.taxaOk = true;
  m = { saldo: true, aberto: null };
  h.banco = bancoFalso(responder);
  h.papel.mockResolvedValue({ ok: true, user: { id: "admin-1", email: "admin@loja.com" }, org: { orgId: ORG } });
  h.ad.iniciarRecarga.mockResolvedValue({ url: URL_NOVA, sessaoId: "cs_1", expiraEm: new Date("2026-12-11T12:00:00Z") });
});

describe("checkout da recarga de Otis Coins", () => {
  it("exige admin no servidor: a recusa do requireRole sai como veio e nada acontece", async () => {
    h.papel.mockResolvedValue({ ok: false, response: NextResponse.json({}, { status: 403 }) });
    expect((await comprar()).status).toBe(403);
    expect(h.papel).toHaveBeenCalledWith("admin", expect.anything());
    expect(h.ad.iniciarRecarga).not.toHaveBeenCalled();
    expect(escritas()).toEqual([]);
  });

  it.each([
    ["pacote desconhecido", { pacote: "coins_1" }],
    ["preço vindo do navegador", { pacote: "coins_2500", preco_cents: 1 }],
    ["quantidade vinda do navegador", { coins: 999999 }],
  ])("%s: 400", async (_caso, corpo) => {
    expect((await comprar(corpo)).status).toBe(400);
    expect(h.ad.iniciarRecarga).not.toHaveBeenCalled();
  });

  it("chave de TESTE: admin comum da empresa é recusado e nada acontece", async () => {
    h.modo = "teste";
    for (const user of [
      { id: "admin-1", email: "a@loja.com", is_platform_admin: false },
      { id: "sup-1", email: "s@estallo.com", is_platform_admin: true, platform_admin_scope: "support_readonly" },
    ]) {
      h.papel.mockResolvedValue({ ok: true, user, org: { orgId: ORG } });
      const res = await comprar();
      expect(res.status).toBe(403);
      expect(await codigo(res)).toBe("recarga_indisponivel");
    }
    expect(h.ad.iniciarRecarga).not.toHaveBeenCalled();
    expect(escritas()).toEqual([]);
  });

  it("chave de TESTE: o administrador da plataforma que é admin da empresa compra", async () => {
    h.modo = "teste";
    h.papel.mockResolvedValue({
      ok: true,
      user: { id: "dono-1", email: "d@estallo.com", is_platform_admin: true, platform_admin_scope: "full" },
      org: { orgId: ORG },
    });
    expect((await comprar()).status).toBe(200);
    // sem o atalho de platform admin: o papel na empresa continua exigido
    expect(h.papel).toHaveBeenCalledWith("admin", expect.not.objectContaining({ allowPlatformAdmin: expect.anything() }));
  });

  it("organização isenta não compra; sem Stripe conectada não há link; acima do limite, 429", async () => {
    m.saldo = false;
    expect(await codigo(await comprar())).toBe("sem_saldo_de_coins");
    m.saldo = true;
    h.modo = null;
    expect(await codigo(await comprar())).toBe("provedor_nao_conectado");
    h.modo = "producao";
    h.taxaOk = false;
    expect((await comprar()).status).toBe(429);
    expect(h.ad.iniciarRecarga).not.toHaveBeenCalled();
  });

  it("caminho feliz: preço do servidor, chave de idempotência, link gravado e audit", async () => {
    expect((await (await comprar()).json()).data).toEqual({ url: URL_NOVA });
    expect(h.ad.iniciarRecarga.mock.calls[0]?.[0]).toMatchObject({
      clienteRef: "cus_1",
      orgId: ORG,
      pacote: { id: "coins_10000", coins: 10_000, precoCents: 49_700 },
      chaveIdempotencia: CHAVE,
    });
    expect(argumentos(escritas().at(-1)!, "update")?.[0]).toMatchObject({ url: URL_NOVA, sessao_id: "cs_1", pacote: "coins_10000" });
    expect(h.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "otis.recarga_iniciada", organizationId: ORG }));
  });

  it("link aberto do mesmo pacote é devolvido de novo; já pago, gera outro", async () => {
    m.aberto = { pacote: "coins_10000", url: "https://checkout.stripe.com/c/pay/cs_0", sessao_id: "cs_0", expira_em: emUmaHora() };
    h.ad.lerRecarga.mockResolvedValue({ status: "open" });
    expect((await (await comprar()).json()).data).toEqual({ url: "https://checkout.stripe.com/c/pay/cs_0" });
    expect(h.ad.iniciarRecarga).not.toHaveBeenCalled();
    h.ad.lerRecarga.mockResolvedValue({ status: "complete" });
    expect((await (await comprar()).json()).data).toEqual({ url: URL_NOVA });
  });

  it("outro clique gerando o link: 409", async () => {
    m.aberto = { pacote: null, url: null, sessao_id: null, expira_em: new Date(Date.now() + 60_000).toISOString() };
    expect(await codigo(await comprar())).toBe("checkout_em_preparo");
    expect(h.ad.iniciarRecarga).not.toHaveBeenCalled();
  });

  it("provedor fora do ar: 503 e a reserva é liberada", async () => {
    h.ad.iniciarRecarga.mockRejectedValue(new ErroDoProvedor(503, "api_error", true));
    expect(await codigo(await comprar())).toBe("provedor_indisponivel");
    expect(argumentos(escritas().at(-1)!, "update")?.[0]).toEqual({ expira_em: new Date(0).toISOString() });
  });
});
