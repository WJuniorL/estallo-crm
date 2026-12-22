import { describe, expect, it } from "vitest";

import { decideMotivoDaPerda, motivoDaPerdaExigido } from "@/lib/leads/motivo-da-perda";

/**
 * O funil decide se perder exige motivo (Configurações › Funis › Ganho e perda).
 * O padrão é EXIGIR — é o que o produto sempre fez; só `lost_reason_required: false`
 * explícito dispensa, e o motivo informado continua gravado quando vem.
 */
const perda = { id: "s", is_lost: true };

describe("motivo da perda opcional por funil", () => {
  it("padrão: exige", () => {
    expect(motivoDaPerdaExigido(null)).toBe(true);
    expect(motivoDaPerdaExigido({})).toBe(true);
    expect(decideMotivoDaPerda({ etapaDeDestino: perda }).ok).toBe(false);
    expect(decideMotivoDaPerda({ etapaDeDestino: perda, settingsDoFunil: { lost_reason_required: true } }).ok).toBe(false);
  });

  it("desligado: a perda passa sem motivo", () => {
    expect(decideMotivoDaPerda({ etapaDeDestino: perda, settingsDoFunil: { lost_reason_required: false } })).toEqual({ ok: true, patch: {} });
  });

  it("desligado, mas com motivo informado: ele é gravado", () => {
    expect(
      decideMotivoDaPerda({ etapaDeDestino: perda, motivo: "price", settingsDoFunil: { lost_reason_required: false } }),
    ).toEqual({ ok: true, patch: { lost_reason: "price" } });
  });

  it("etapa que não é de perda nunca pergunta", () => {
    expect(decideMotivoDaPerda({ etapaDeDestino: { id: "x", is_lost: false } }).ok).toBe(true);
  });
});
