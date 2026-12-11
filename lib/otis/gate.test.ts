import { describe, expect, it } from "vitest";

import { chaveDeCoins, decidirSaldoDeCoins } from "./gate";

const decidir = (e: Partial<Parameters<typeof decidirSaldoDeCoins>[0]>) =>
  decidirSaldoDeCoins({ chave: "bloquear", purpose: "agent_turn", saldo: 0, ...e });

describe("gate de Otis Coins", () => {
  it("segue quando o saldo cobre o preço; barra quando falta", () => {
    expect(decidir({ saldo: 5 })).toBe("seguir");
    expect(decidir({ saldo: 4 })).toBe("bloquear");
    expect(decidir({ saldo: 2, purpose: "draft_suggestion" })).toBe("seguir");
  });

  it("o interruptor afrouxa", () => {
    expect(decidir({ chave: "avisar" })).toBe("avisar");
    expect(decidir({ chave: "off" })).toBe("seguir");
  });

  it("isentos nunca são barrados", () => {
    expect(decidir({ saldo: null })).toBe("seguir"); // sem linha em otis_saldos
    expect(decidir({ jaCobrada: true })).toBe("seguir");
    for (const purpose of ["checkpoint", "intent_router", "connection_test", "jailbreak_detect", "promise_semantic", "ponto_novo_sem_preco"]) {
      expect(decidir({ purpose }), purpose).toBe("seguir");
    }
  });

  it("a variável nasce em avisar, e lixo não vira bloqueio", () => {
    expect(chaveDeCoins(undefined)).toBe("bloquear");
    expect(chaveDeCoins("sim")).toBe("bloquear");
    expect(chaveDeCoins("avisar")).toBe("avisar");
    expect(chaveDeCoins(" Bloquear ")).toBe("bloquear");
    expect(chaveDeCoins("off")).toBe("off");
  });
});
