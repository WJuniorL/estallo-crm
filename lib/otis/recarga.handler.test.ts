/**
 * O crédito da recarga: só o que a RELEITURA na Stripe confirma. E o aviso da
 * recarga não se confunde com o de assinatura.
 */
import { createHmac } from "node:crypto";

import { beforeEach, describe, expect, it, vi } from "vitest";

import type { EventRow } from "@/lib/event-log/dispatcher";

const h = vi.hoisted(() => ({ lerRecarga: vi.fn(), rpc: vi.fn(), audit: vi.fn(), modo: "teste" }));
vi.mock("@/lib/cobranca/provedores", () => ({ adaptadorStripe: () => ({ lerRecarga: h.lerRecarga }), modoDoProvedor: async () => h.modo }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ rpc: h.rpc }) }));
vi.mock("@/lib/audit", () => ({ audit: h.audit }));
vi.mock("@/lib/logger", () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } }));

import { ErroDoProvedor } from "@/lib/cobranca/provedores/contrato";
import { verificarWebhookStripe } from "@/lib/cobranca/provedores/stripe";

import { recargaSinalHandler } from "./recarga.handler";

const ORG = "dddddddd-0000-4000-8000-000000000001";
const linha = (sessao_id: unknown = "cs_1"): EventRow => ({
  id: "ev-1", organization_id: ORG, event_type: "otis.recarga_sinal", entity_kind: "organization", entity_id: ORG,
  payload: { sessao_id }, metadata: {}, consumed_by: [], attempts: 0,
});
const metadata = { tipo: "otis_recarga", organization_id: ORG, pacote: "coins_2500", coins: "2500", valor_cents: "14700" };
const PAGA = { id: "cs_1", mode: "payment", status: "complete", payment_status: "paid", livemode: false, amount_total: 14_700, currency: "brl", metadata };

beforeEach(() => {
  vi.clearAllMocks();
  h.modo = "teste";
  h.lerRecarga.mockResolvedValue(PAGA);
  h.rpc.mockResolvedValue({ data: true, error: null });
});

describe("recargaSinalHandler", () => {
  it("paga e conferida: credita a quantidade registrada na sessão e audita", async () => {
    expect(await recargaSinalHandler.handle(linha())).toMatchObject({ status: "ok", detail: "creditada" });
    expect(h.rpc).toHaveBeenCalledWith("fn_otis_creditar_recarga", { p_org: ORG, p_sessao: "cs_1", p_coins: 2500, p_valor_cents: 14_700 });
    expect(h.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "otis.recarga_creditada" }));
  });

  it("preço do pacote mudou com a sessão aberta: credita o que foi vendido", async () => {
    h.lerRecarga.mockResolvedValue({ ...PAGA, amount_total: 9_900, metadata: { ...metadata, coins: "2000", valor_cents: "9900" } });
    expect(await recargaSinalHandler.handle(linha())).toMatchObject({ status: "ok", detail: "creditada" });
    expect(h.rpc).toHaveBeenCalledWith("fn_otis_creditar_recarga", { p_org: ORG, p_sessao: "cs_1", p_coins: 2000, p_valor_cents: 9_900 });
  });

  it.each([
    ["sessão de teste com a chave real", "producao", false],
    ["sessão real com a chave de teste", "teste", true],
  ])("%s: não credita", async (_caso, modo, livemode) => {
    h.modo = modo;
    h.lerRecarga.mockResolvedValue({ ...PAGA, livemode });
    expect(await recargaSinalHandler.handle(linha())).toMatchObject({ status: "skipped", detail: "modo_divergente" });
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("sessão real com a chave real credita", async () => {
    h.modo = "producao";
    h.lerRecarga.mockResolvedValue({ ...PAGA, livemode: true });
    expect(await recargaSinalHandler.handle(linha())).toMatchObject({ detail: "creditada" });
  });

  it("a segunda entrega não audita de novo", async () => {
    h.rpc.mockResolvedValue({ data: false, error: null });
    expect(await recargaSinalHandler.handle(linha())).toMatchObject({ status: "ok", detail: "ja_creditada" });
    expect(h.audit).not.toHaveBeenCalled();
  });

  it.each([
    ["Pix ou boleto ainda não pago", { payment_status: "unpaid" }, "skipped"],
    ["sessão de assinatura", { mode: "subscription" }, "skipped"],
    ["sessão de outra empresa", { metadata: { ...metadata, organization_id: "dddddddd-0000-4000-8000-000000000002" } }, "skipped"],
    ["sessão sem a marca da recarga", { metadata: { organization_id: ORG } }, "skipped"],
    ["valor pago diferente do registrado na sessão", { amount_total: 100 }, "error"],
    ["outra moeda", { currency: "usd" }, "error"],
    ["sessão sem a quantidade registrada", { metadata: { ...metadata, coins: "" } }, "error"],
  ])("%s: não credita", async (_caso, mudanca, status) => {
    h.lerRecarga.mockResolvedValue({ ...PAGA, ...mudanca });
    expect((await recargaSinalHandler.handle(linha())).status).toBe(status);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("Stripe fora do ar tenta de novo; chave quebrada adia sem desistir; sessão inexistente é ignorada", async () => {
    h.lerRecarga.mockRejectedValue(new ErroDoProvedor(503, "api_error", true));
    expect((await recargaSinalHandler.handle(linha())).status).toBe("error");
    h.lerRecarga.mockRejectedValue(new ErroDoProvedor(401, "chave_invalida", false, true));
    expect((await recargaSinalHandler.handle(linha())).status).toBe("retry");
    h.lerRecarga.mockRejectedValue(new ErroDoProvedor(404, "resource_missing", false));
    expect((await recargaSinalHandler.handle(linha())).status).toBe("skipped");
    expect((await recargaSinalHandler.handle(linha(42))).status).toBe("skipped");
    expect(h.rpc).not.toHaveBeenCalled();
  });
});

describe("o aviso da Stripe", () => {
  const SEGREDO = "whsec_teste";
  const sinal = (type: string, object: Record<string, unknown>) => {
    const corpo = JSON.stringify({ id: "evt_1", type, data: { object } });
    const t = Math.floor(Date.now() / 1000);
    const v1 = createHmac("sha256", SEGREDO).update(`${t}.${corpo}`).digest("hex");
    return verificarWebhookStripe(corpo, new Headers({ "stripe-signature": `t=${t},v1=${v1}` }), SEGREDO, new Date());
  };

  it.each(["checkout.session.completed", "checkout.session.async_payment_succeeded"])("%s de recarga leva o ponteiro da sessão", (type) => {
    expect(sinal(type, { id: "cs_1", mode: "payment", customer: "cus_1", metadata })?.recarga).toEqual({ sessaoId: "cs_1", orgId: ORG });
  });

  it("checkout de assinatura e pagamento avulso de outra venda seguem como cobrança", () => {
    expect(sinal("checkout.session.completed", { id: "cs_2", mode: "subscription", customer: "cus_1", metadata: { organization_id: ORG } })?.recarga).toBeUndefined();
    expect(sinal("checkout.session.completed", { id: "cs_3", mode: "payment", customer: "cus_1" })?.recarga).toBeUndefined();
  });
});
