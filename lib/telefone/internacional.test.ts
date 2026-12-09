import { describe, expect, it } from "vitest";

import { buscarPaises, lerDigitado, separarTelefone } from "./internacional";

describe("telefone internacional", () => {
  it("Brasil: máscara nacional e valor em E.164", () => {
    expect(lerDigitado("77997000332", "BR")).toMatchObject({ pais: "BR", mostrado: "(77) 99700-0332", valor: "+5577997000332" });
  });
  it("o +DDI digitado troca o país", () => {
    expect(lerDigitado("+1 201 555 0123", "BR")).toMatchObject({ pais: "US", valor: "+12015550123" });
  });
  it("DDI que não existe é avisado", () => {
    expect(lerDigitado("+999123", "BR").ddiDesconhecido).toBe(true);
  });
  it("o valor gravado volta para o campo com país e máscara", () => {
    expect(separarTelefone("+5577997000332")).toEqual({ pais: "BR", mostrado: "(77) 99700-0332" });
    expect(separarTelefone("5577997000332")).toEqual({ pais: "BR", mostrado: "(77) 99700-0332" });
    expect(separarTelefone("+351912345678").pais).toBe("PT");
    expect(separarTelefone(null)).toEqual({ pais: "BR", mostrado: "" });
  });
  it("busca país por nome sem acento ou por DDI", () => {
    expect(buscarPaises("eua")[0]?.iso ?? buscarPaises("estados")[0]?.iso).toBe("US");
    expect(buscarPaises("+351").map((p) => p.iso)).toContain("PT");
    expect(buscarPaises("")[0]?.iso).toBe("BR");
  });
});
