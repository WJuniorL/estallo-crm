import { describe, expect, it } from "vitest";

import { normalizarMoedaBRLDeFormulario, normalizarNumeroDeFormulario } from "@/lib/webhooks/formulario";

describe("campos numéricos de formulário", () => {
  it.each([
    ["42", { ok: true, value: 42 }],
    ["3.5", { ok: true, value: 3.5 }],
    ["12abc", { ok: false }],
    ["1,5", { ok: false }],
  ])("valida número simples %s", (input, expected) => {
    expect(normalizarNumeroDeFormulario(input)).toEqual(expected);
  });

  it.each([
    ["R$ 1.250,00", { ok: true, value: 1250 }],
    ["10.000,50", { ok: true, value: 10000.5 }],
    ["1250", { ok: true, value: 1250 }],
    ["R$ 1.2x0,00", { ok: false }],
  ])("normaliza moeda BRL %s", (input, expected) => {
    expect(normalizarMoedaBRLDeFormulario(input)).toEqual(expected);
  });
});
