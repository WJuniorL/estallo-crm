import { describe, expect, it } from "vitest";

import { diferencaProporcional } from "./diferenca";

const base = { precoAtualCents: 213_400, precoNovoCents: 818_200, intervalo: "ano" as const };

describe("diferencaProporcional", () => {
  it("no meio do período paga cerca de metade da diferença", () => {
    const r = diferencaProporcional({
      ...base,
      proximoVencimento: new Date("2027-07-02T00:00:00Z"),
      agora: new Date("2027-01-01T00:00:00Z"),
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.fracaoRestante).toBeCloseTo(0.5, 1);
      expect(r.cents).toBe(Math.round((818_200 - 213_400) * r.fracaoRestante));
    }
  });

  it("no primeiro dia do período paga a diferença inteira; no último, quase nada", () => {
    const venc = new Date("2027-12-14T00:00:00Z");
    expect(
      diferencaProporcional({
        ...base,
        proximoVencimento: venc,
        agora: new Date("2026-12-14T00:00:00Z"),
      }),
    ).toMatchObject({ ok: true, cents: 604_800 });
    expect(
      diferencaProporcional({
        ...base,
        proximoVencimento: venc,
        agora: new Date("2027-12-13T23:00:00Z"),
      }),
    ).toMatchObject({ ok: false, motivo: "pouco_tempo" });
  });

  it("plano que não é maior, ou sem data de vencimento, não gera cobrança", () => {
    const venc = new Date("2027-12-14T00:00:00Z");
    const agora = new Date("2027-01-01T00:00:00Z");
    expect(
      diferencaProporcional({
        ...base,
        precoNovoCents: base.precoAtualCents,
        proximoVencimento: venc,
        agora,
      }),
    ).toMatchObject({ ok: false, motivo: "plano_nao_e_maior" });
    expect(diferencaProporcional({ ...base, proximoVencimento: null, agora })).toMatchObject({
      ok: false,
      motivo: "sem_vencimento",
    });
  });

  it("vencimento já passado: fração zero, sem cobrança", () => {
    expect(
      diferencaProporcional({
        ...base,
        proximoVencimento: new Date("2026-01-01T00:00:00Z"),
        agora: new Date("2026-06-01T00:00:00Z"),
      }),
    ).toMatchObject({ ok: false, motivo: "pouco_tempo" });
  });
});
