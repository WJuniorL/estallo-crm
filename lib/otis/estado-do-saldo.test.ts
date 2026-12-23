import { describe, expect, it } from "vitest";

import { estadoDoSaldo } from "./estado-do-saldo";

describe("estadoDoSaldo", () => {
  it("zerado quando não cobre uma resposta do agente (2 coins)", () => {
    expect(estadoDoSaldo(0, 5000)).toBe("zerado");
    expect(estadoDoSaldo(1, 5000)).toBe("zerado");
    expect(estadoDoSaldo(2, 5000)).toBe("baixo");
  });

  it("baixo em 20% ou menos da franquia, igual ao aviso da Central", () => {
    expect(estadoDoSaldo(1000, 5000)).toBe("baixo");
    expect(estadoDoSaldo(1001, 5000)).toBe("normal");
  });

  it("saldo acima da franquia (recarga somada) é normal", () => {
    expect(estadoDoSaldo(12_000, 5000)).toBe("normal");
  });

  it("franquia pequena não deixa o saldo ficar 'baixo' acima do que ela inclui", () => {
    expect(estadoDoSaldo(10, 0)).toBe("normal");
  });
});
