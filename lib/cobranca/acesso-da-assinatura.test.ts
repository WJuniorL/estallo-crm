import { describe, expect, it } from "vitest";

import { acessoDaAssinatura, type AssinaturaParaAcesso } from "./acesso-da-assinatura";

const venceuEm = new Date("2026-12-06T19:00:00.000Z");
const bloqueiaEm = new Date("2026-12-11T19:00:00.000Z");
const dentro = new Date(bloqueiaEm.getTime() - 1);
const emAtraso: AssinaturaParaAcesso = {
  estado: "em_atraso",
  trialAte: null,
  vencidaDesde: venceuEm,
  proximoVencimento: "2027-01-06T19:00:00.000Z",
};

describe("acesso da assinatura", () => {
  it("libera quem não tem assinatura e quem tem plano ativo", () => {
    expect(acessoDaAssinatura(null, bloqueiaEm)).toEqual({ tipo: "liberado" });
    expect(acessoDaAssinatura({ ...emAtraso, estado: "ativa" }, bloqueiaEm)).toEqual({ tipo: "liberado" });
  });

  it.each<AssinaturaParaAcesso>([
    emAtraso,
    { ...emAtraso, estado: "trial", trialAte: venceuEm, vencidaDesde: null },
    { ...emAtraso, estado: "cancelada", proximoVencimento: venceuEm },
  ])("usa cinco dias corridos no estado $estado", (assinatura) => {
    expect(acessoDaAssinatura(assinatura, dentro)).toEqual({ tipo: "tolerancia", venceuEm, bloqueiaEm });
    expect(acessoDaAssinatura(assinatura, bloqueiaEm)).toEqual({ tipo: "somente_leitura", venceuEm, bloqueiaEm });
  });

  it("mantém liberado o restante do período pago em um cancelamento", () => {
    expect(acessoDaAssinatura({ ...emAtraso, estado: "cancelada" }, bloqueiaEm)).toEqual({ tipo: "liberado" });
  });

  it("a confirmação do pagamento libera imediatamente o acesso", () => {
    expect(acessoDaAssinatura(emAtraso, bloqueiaEm).tipo).toBe("somente_leitura");
    expect(acessoDaAssinatura({ ...emAtraso, estado: "ativa", vencidaDesde: null }, bloqueiaEm).tipo).toBe("liberado");
  });
});
