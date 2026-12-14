import { describe, expect, it } from "vitest";

import { aplicarEntrada } from "./entrada";

const linha = { preco_avista: "4999.00", total: "5738.85", parcelas: 12, valor_parcela: "478.24" };

describe("aplicarEntrada", () => {
  it("cobra o acréscimo só sobre o saldo", () => {
    expect(aplicarEntrada(linha, 2000).com_entrada).toEqual({
      entrada: "2000.00",
      saldo_sem_acrescimo: "2999.00",
      valor_parcela: "286.90",
      total_parcelado: "3442.85",
      total_com_entrada: "5442.85",
    });
  });

  it("não inventa conta sem as colunas ou com entrada que cobre o preço", () => {
    expect(aplicarEntrada(linha, 4999)).toBe(linha);
    expect(aplicarEntrada({ nome: "x" }, 100)).toEqual({ nome: "x" });
  });
});
