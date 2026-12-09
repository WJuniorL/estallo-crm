import { describe, expect, it } from "vitest";

import { trocasDeConexao } from "./trocas-de-conexao";

describe("trocasDeConexao", () => {
  it("marca só a mensagem que muda de conexão em relação à anterior", () => {
    const m = (id: string, s: string | null) => ({ id, channel_session_id: s });
    expect([...trocasDeConexao([m("1", "a"), m("2", "a"), m("3", "b"), m("4", null), m("5", "b"), m("6", "a")])]).toEqual([
      "3",
      "6",
    ]);
    expect(trocasDeConexao([])).toEqual(new Set());
  });
});
