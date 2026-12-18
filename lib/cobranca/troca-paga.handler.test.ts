import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  bancoFalso,
  type BancoFalso,
  type Cadeia,
  type Resposta,
} from "@/tests/helpers/banco-falso-da-cobranca";

const h = vi.hoisted(() => ({
  modo: "producao" as "teste" | "producao",
  lerRecarga: vi.fn(),
  trocarPlano: vi.fn(),
  audit: vi.fn(),
}));
vi.mock("@/lib/cobranca/provedores", () => ({
  modoDoProvedor: async () => h.modo,
  adaptadorStripe: () => ({ lerRecarga: h.lerRecarga }),
  adaptador: () => ({ trocarPlano: h.trocarPlano }),
}));
vi.mock("@/lib/audit", () => ({ audit: h.audit }));
const admin = vi.hoisted(() => ({ atual: null as unknown }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => admin.atual }));

import { ErroDoProvedor } from "@/lib/cobranca/provedores/contrato";
import type { EventRow } from "@/lib/event-log/dispatcher";

import { trocaPagaSinalHandler } from "./troca-paga.handler";

const ORG = "eeeeeeee-0000-4000-8000-0000000000bb";
const DESTINO = "11111111-0000-4000-8000-0000000000d1";
const ORIGEM = "11111111-0000-4000-8000-0000000000a1";
const linha = (extra: Record<string, unknown> = {}) =>
  ({ organization_id: ORG, payload: { sessao_id: "cs_1", ...extra } }) as unknown as EventRow;
const SESSAO = {
  id: "cs_1",
  mode: "payment",
  payment_status: "paid",
  livemode: true,
  amount_total: 3468,
  currency: "brl",
  metadata: { tipo: "troca_de_plano", organization_id: ORG, plano_destino_id: DESTINO },
};

let m: { troca: Record<string, unknown> | null; assinatura: Record<string, unknown>; rpc: string };
let banco: BancoFalso;

function responder(c: Cadeia): Resposta {
  if (c.tabela === "cobranca_trocas_de_plano") return { data: m.troca };
  if (c.tabela === "cobranca_assinaturas") return { data: m.assinatura };
  if (c.tabela === "cobranca_planos")
    return { data: { id: DESTINO, nome: "Profissional", preco_cents: 9990, intervalo: "mes" } };
  return {};
}

beforeEach(() => {
  vi.clearAllMocks();
  h.modo = "producao";
  h.lerRecarga.mockResolvedValue({ ...SESSAO });
  h.trocarPlano.mockResolvedValue(undefined);
  m = {
    troca: {
      plano_origem_id: ORIGEM,
      plano_destino_id: DESTINO,
      valor_cents: 3468,
      estado: "aberta",
    },
    assinatura: { provedor: null, provedor_assinatura_id: null },
    rpc: "aplicada",
  };
  banco = bancoFalso(responder, () => ({ data: m.rpc }));
  admin.atual = banco.cliente;
});

const rodar = (row = linha()) => trocaPagaSinalHandler.handle(row);

describe("cobranca.troca_sinal", () => {
  it("⭐ pago, desta empresa e no valor registrado: aplica o plano (uma vez, pela sessão) e audita", async () => {
    expect(await rodar()).toMatchObject({ status: "ok", detail: "aplicada" });
    expect(banco.rpcs).toEqual([
      { nome: "fn_cobranca_aplicar_troca_paga", args: { p_org: ORG, p_sessao: "cs_1" } },
    ]);
    expect(h.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "cobranca.plano_trocado",
        metadata: expect.objectContaining({ quando: "pago", valor_cents: 3468 }),
      }),
    );
    // plano lançado à mão: não há assinatura no provedor para subir de preço
    expect(h.trocarPlano).not.toHaveBeenCalled();
  });

  it("⭐ com assinatura viva no provedor: o preço da PRÓXIMA fatura sobe ANTES de o plano ser gravado", async () => {
    m.assinatura = { provedor: "stripe", provedor_assinatura_id: "sub_1" };
    const ordem: string[] = [];
    h.trocarPlano.mockImplementation(async () => void ordem.push("provedor"));
    banco = bancoFalso(responder, () => (ordem.push("banco"), { data: "aplicada" }));
    admin.atual = banco.cliente;
    expect(await rodar()).toMatchObject({ status: "ok", detail: "aplicada" });
    expect(h.trocarPlano).toHaveBeenCalledWith({
      assinaturaRef: "sub_1",
      plano: { id: DESTINO, nome: "Profissional", precoCents: 9990, intervalo: "mes" },
    });
    expect(ordem).toEqual(["provedor", "banco"]);
  });

  it("o provedor não subiu o preço: erro (o dreno tenta de novo) e o plano NÃO é gravado", async () => {
    m.assinatura = { provedor: "stripe", provedor_assinatura_id: "sub_1" };
    h.trocarPlano.mockRejectedValue(new ErroDoProvedor(503, "api_error", true));
    expect(await rodar()).toMatchObject({ status: "error" });
    expect(banco.rpcs).toEqual([]);
  });

  it("segundo aviso da mesma sessão: ja_aplicada, sem nova cobrança nem auditoria", async () => {
    m.rpc = "ja_aplicada";
    expect(await rodar()).toMatchObject({ status: "ok", detail: "ja_aplicada" });
    expect(h.audit).not.toHaveBeenCalled();
    m.troca = { ...(m.troca as object), estado: "aplicada" };
    banco = bancoFalso(responder, () => ({ data: "ja_aplicada" }));
    admin.atual = banco.cliente;
    expect(await rodar()).toMatchObject({ status: "ok", detail: "ja_aplicada" });
    expect(banco.rpcs).toEqual([]);
  });

  it.each([
    [
      "sessão ainda não paga (Pix/boleto concluem antes de pagar)",
      { payment_status: "unpaid" },
      "nao_paga",
    ],
    [
      "sessão de outra empresa",
      { metadata: { ...SESSAO.metadata, organization_id: "outra" } },
      "sessao_alheia",
    ],
    [
      "sessão que não é de troca de plano",
      { metadata: { tipo: "otis_recarga", organization_id: ORG } },
      "sessao_alheia",
    ],
    ["sessão de teste com a chave real conectada", { livemode: false }, "modo_divergente"],
  ])("⭐ %s: não aplica nada", async (_n, extra, motivo) => {
    h.lerRecarga.mockResolvedValue({ ...SESSAO, ...extra });
    expect(await rodar()).toMatchObject({ status: "skipped", detail: motivo });
    expect(banco.rpcs).toEqual([]);
  });

  it("⭐ valor pago diferente do que o servidor registrou: erro, nada aplicado", async () => {
    h.lerRecarga.mockResolvedValue({ ...SESSAO, amount_total: 100 });
    expect(await rodar()).toMatchObject({ status: "error" });
    expect(banco.rpcs).toEqual([]);
  });

  it("sessão que o servidor nunca criou (sinal forjado): troca_desconhecida", async () => {
    m.troca = null;
    expect(await rodar()).toMatchObject({ status: "skipped", detail: "troca_desconhecida" });
    expect(banco.rpcs).toEqual([]);
  });

  it("empresa sem assinatura no momento da confirmação: não some em silêncio — fica registrado como pulado com o motivo", async () => {
    m.rpc = "sem_assinatura";
    expect(await rodar()).toMatchObject({ status: "skipped", detail: "sem_assinatura" });
    expect(h.audit).not.toHaveBeenCalled();
  });

  it("chave da Stripe quebrada: retry (há dinheiro pago esperando), sem gastar tentativa", async () => {
    h.lerRecarga.mockRejectedValue(new ErroDoProvedor(401, "invalid_api_key", false, true));
    expect(await rodar()).toMatchObject({ status: "retry" });
  });

  it("evento sem sessão: ignorado", async () => {
    expect(await rodar({ organization_id: ORG, payload: {} } as unknown as EventRow)).toMatchObject(
      { status: "skipped", detail: "sem_sessao" },
    );
  });
});
