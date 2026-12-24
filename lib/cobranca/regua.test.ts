import { describe, expect, it } from "vitest";

import { decidirRegua, type AssinaturaNaRegua, type OrgNaRegua } from "./regua";

/**
 * A RÉGUA (spec da cobrança do revendedor §3.2, §12): cada garantia da spec é
 * um caso. `agora` é fixo; as horas são corridas, nunca dias de calendário.
 */
const AGORA = new Date("2026-10-10T12:00:00Z");
const HORA = 3_600_000;
const ha = (horas: number) => new Date(AGORA.getTime() - horas * HORA);
const em = (horas: number) => new Date(AGORA.getTime() + horas * HORA);

const ATIVA: OrgNaRegua = { status: "active", suspendedKind: null, suspendedAt: null };
const SUSPENSA_POR_COBRANCA: OrgNaRegua = { status: "suspended", suspendedKind: "cobranca", suspendedAt: ha(24 * 15) };
const SUSPENSA_ADMINISTRATIVA: OrgNaRegua = { status: "suspended", suspendedKind: "administrativa", suspendedAt: ha(24) };
const REDIGIDA: OrgNaRegua = { status: "redacted", suspendedKind: "cobranca", suspendedAt: ha(24) };

function a(p: Partial<AssinaturaNaRegua> = {}): AssinaturaNaRegua {
  return {
    estado: "ativa", temProvedor: true, cancelaNoFim: false, assinaturasVivas: 1, trialAte: null,
    vencidaDesde: null, proximoVencimento: null, ultimoAviso: null, ultimoAvisoEm: null, ...p,
  };
}
const decidir = (x: AssinaturaNaRegua, org: OrgNaRegua = ATIVA) => decidirRegua(x, org, AGORA);

/** Em atraso há `dias`, com o aviso final dado há `horas`. */
const comAvisoFinal = (dias: number, horas: number, p: Partial<AssinaturaNaRegua> = {}) =>
  a({ estado: "em_atraso", vencidaDesde: ha(dias * 24), ultimoAviso: "suspende_em_breve", ultimoAvisoEm: ha(horas), ...p });

describe("sem dívida", () => {
  it("em dia, org ativa: nada (boleto aberto dentro da validade chega aqui como 'ativa')", () => {
    expect(decidir(a()).acao).toEqual({ tipo: "nada" });
  });

  it("teste grátis a 2 dias do fim, sem assinatura: avisa trial_acabando com a data do fim", () => {
    const d = decidir(a({ estado: "trial", temProvedor: false, assinaturasVivas: 0, trialAte: em(48) }));
    expect(d.acao).toEqual({ tipo: "avisar", aviso: "trial_acabando", debitoDesde: null, data: em(48), origem: "teste" });
  });

  it("teste grátis com a 1ª cobrança já agendada no provedor não recebe trial_acabando", () => {
    expect(decidir(a({ estado: "trial", trialAte: em(48), assinaturasVivas: 1 })).acao).toEqual({ tipo: "nada" });
  });

  it("cancelada com o período pago ainda em curso: nada", () => {
    expect(decidir(a({ estado: "cancelada", proximoVencimento: em(24 * 10) })).acao).toEqual({ tipo: "nada" });
  });
});

describe("a dívida e os avisos", () => {
  it("⭐ plano pago à mão (sem provedor) vence na data gravada: em_atraso desde ela", () => {
    const manual = { temProvedor: false, assinaturasVivas: 0 };
    expect(decidir(a({ ...manual, proximoVencimento: em(1) })).estado).toBe("ativa");
    expect(decidir(a(manual)).estado).toBe("ativa");
    const d = decidir(a({ ...manual, proximoVencimento: ha(24) }));
    expect(d.estado).toBe("em_atraso");
    expect(d.gravarVencidaDesde).toEqual(ha(24));
    expect(d.acao).toEqual({ tipo: "avisar", aviso: "venceu", debitoDesde: ha(24), data: ha(24), origem: "atraso" });
    expect(decidir(a({ ...manual, proximoVencimento: ha(24 * 6) })).acao).toEqual({ tipo: "suspender", debitoDesde: ha(24 * 6) });
  });

  it("⭐ teste vencido sem provedor vira em_atraso desde o fim do teste, e avisa 'venceu'", () => {
    const d = decidir(a({ estado: "trial", temProvedor: false, assinaturasVivas: 0, trialAte: ha(24) }));
    expect(d.estado).toBe("em_atraso");
    expect(d.gravarVencidaDesde).toEqual(ha(24));
    expect(d.acao).toEqual({ tipo: "avisar", aviso: "venceu", debitoDesde: ha(24), data: ha(24), origem: "teste" });
  });

  it("em atraso há 1 dia, sem aviso: 'venceu', com a data da dívida", () => {
    expect(decidir(a({ estado: "em_atraso", vencidaDesde: ha(24) })).acao).toEqual({
      tipo: "avisar", aviso: "venceu", debitoDesde: ha(24), data: ha(24), origem: "atraso",
    });
  });

  it("avisa durante os dois últimos dias com o prazo exato de renovação", () => {
    const d = decidir(a({ estado: "em_atraso", vencidaDesde: ha(24 * 4), ultimoAviso: "venceu", ultimoAvisoEm: ha(24 * 3) }));
    expect(d.acao).toEqual({ tipo: "avisar", aviso: "suspende_em_breve", debitoDesde: ha(24 * 4), data: em(24), origem: "atraso" });
  });

  it("em atraso sem vencida_desde (linha antiga): grava agora como início da dívida", () => {
    expect(decidir(a({ estado: "em_atraso" })).gravarVencidaDesde).toEqual(AGORA);
  });

  it("cancelada com o período pago já vencido: avisa e aplica a tolerância", () => {
    expect(decidir(a({ estado: "cancelada", proximoVencimento: ha(1) })).acao).toEqual({
      tipo: "avisar", aviso: "venceu", debitoDesde: ha(1), data: ha(1), origem: "cancelamento",
    });
  });

  it("cancelada sem período conhecido: a dívida começa agora e fica gravada", () => {
    const d = decidir(a({ estado: "cancelada" }));
    expect(d.gravarVencidaDesde).toEqual(AGORA);
    expect(d.acao).toMatchObject({ tipo: "avisar", aviso: "venceu", origem: "cancelamento" });
  });
});

describe("a suspensão", () => {
  it("⭐ limite passado e aviso final há 49 h: suspende", () => {
    expect(decidir(comAvisoFinal(8, 49)).acao).toEqual({ tipo: "suspender", debitoDesde: ha(24 * 8) });
  });

  it("no instante em que acaba a tolerância, suspende mesmo sem aviso anterior", () => {
    const vencidaDesde = ha(120);
    expect(decidir(a({ estado: "em_atraso", vencidaDesde })).acao).toEqual({
      tipo: "suspender", debitoDesde: vencidaDesde,
    });
    expect(decidir(a({ estado: "em_atraso", vencidaDesde: new Date(vencidaDesde.getTime() + 1) })).acao.tipo).toBe("avisar");
  });

  it("um teste vencido há cinco dias continua bloqueado quando o provedor ainda informa trial", () => {
    const vencidaDesde = ha(120);
    const d = decidir(a({ estado: "trial", trialAte: vencidaDesde }));
    expect(d.estado).toBe("em_atraso");
    expect(d.gravarVencidaDesde).toEqual(vencidaDesde);
    expect(d.acao).toEqual({ tipo: "suspender", debitoDesde: vencidaDesde });
    expect(decidir(a({ estado: "trial", trialAte: vencidaDesde }), SUSPENSA_POR_COBRANCA).acao.tipo).toBe("avisar");
  });
});

describe("o tipo da suspensão manda", () => {
  it("pagou e está suspensa por cobrança: reativa (ativa ou teste vigente)", () => {
    expect(decidir(a(), SUSPENSA_POR_COBRANCA).acao).toEqual({ tipo: "reativar" });
    expect(decidir(a({ estado: "trial", trialAte: em(24) }), SUSPENSA_POR_COBRANCA).acao).toEqual({ tipo: "reativar" });
  });

  it("suspensa por cobrança e ainda devendo, último aviso há menos de 7 dias: nada", () => {
    expect(decidir(comAvisoFinal(9, 60), SUSPENSA_POR_COBRANCA).acao).toEqual({ tipo: "nada" });
  });

  it("⭐ suspensa por cobrança, devendo, último aviso há mais de 7 dias: lembra com 'suspensa' (a régua recupera receita)", () => {
    const divida = a({ estado: "em_atraso", vencidaDesde: ha(24 * 20), ultimoAviso: "suspensa", ultimoAvisoEm: ha(24 * 7 + 1) });
    expect(decidir(divida, SUSPENSA_POR_COBRANCA).acao).toEqual({
      tipo: "avisar", aviso: "suspensa", debitoDesde: ha(24 * 7), data: ha(24 * 20), origem: "atraso",
    });
  });

  it("⭐ suspensa por cobrança: no máximo 4 lembretes, rodando de hora em hora por um ano", () => {
    const suspensaEm = AGORA.getTime();
    const org: OrgNaRegua = { ...SUSPENSA_POR_COBRANCA, suspendedAt: new Date(suspensaEm) };
    let ultimo = new Date(suspensaEm + 1_000); // o e-mail da própria suspensão
    const dias: number[] = [];
    for (let h = 1; h <= 24 * 365; h++) {
      const agora = new Date(suspensaEm + h * HORA);
      const x = a({ estado: "em_atraso", vencidaDesde: ha(24 * 5), ultimoAviso: "suspensa", ultimoAvisoEm: ultimo });
      if (decidirRegua(x, org, agora).acao.tipo === "avisar") {
        ultimo = agora;
        dias.push(Math.floor(h / 24));
      }
    }
    expect(dias).toEqual([7, 14, 21, 28]);
  });

  it("⭐ suspensão administrativa: nem reativa, nem avisa", () => {
    expect(decidir(a(), SUSPENSA_ADMINISTRATIVA).acao).toEqual({ tipo: "nada" });
    expect(decidir(a({ estado: "em_atraso", vencidaDesde: ha(24) }), SUSPENSA_ADMINISTRATIVA).acao).toEqual({ tipo: "nada" });
  });

  it("org redigida com assinatura viva: cancela no provedor uma vez, sem aviso", () => {
    expect(decidir(a(), REDIGIDA).acao).toEqual({ tipo: "cancelar_no_provedor" });
    expect(decidir(a({ cancelaNoFim: true }), REDIGIDA).acao).toEqual({ tipo: "nada" });
    expect(decidir(a({ temProvedor: false }), REDIGIDA).acao).toEqual({ tipo: "nada" });
  });
});
