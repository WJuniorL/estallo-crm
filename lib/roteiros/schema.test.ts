import { describe, expect, it } from "vitest";

import { roteiroSchema, validarParaPublicar, type Roteiro } from "./schema";

const pergunta = (id: string, key: string) =>
  ({ id, tipo: "pergunta", key, label: key, type: "text", required: true, permite_correcao: true }) as const;

const base = (extra: Partial<Roteiro> = {}): Roteiro => ({
  passos: [pergunta("p1", "cidade")],
  max_tentativas_pergunta: 3,
  ...extra,
});

const ctx = (encadeamentos: Array<[string, string, string | null]> = []) => ({
  roteiroId: "A",
  encadeamentos: new Map(encadeamentos.map(([id, nome, proximo]) => [id, { nome, proximo }])),
});

describe("roteiroSchema", () => {
  it("aceita pergunta e skill; recusa campo desconhecido e select sem opção", () => {
    expect(
      roteiroSchema.safeParse({ passos: [pergunta("p1", "cidade"), { id: "s1", tipo: "skill", skill_name: "x" }] }).success,
    ).toBe(true);
    expect(roteiroSchema.safeParse({ passos: [], nodes: [] }).success).toBe(false);
    expect(
      roteiroSchema.safeParse({ passos: [{ ...pergunta("p1", "cor"), type: "select" }] }).success,
    ).toBe(false);
  });

  it("a chave do campo é minúscula, com underscore", () => {
    expect(roteiroSchema.safeParse({ passos: [pergunta("p1", "Cidade Natal")] }).success).toBe(false);
  });
});

describe("validarParaPublicar", () => {
  it("publica quando há uma pergunta e nada repete", () => {
    expect(validarParaPublicar(base(), ctx())).toEqual([]);
  });

  it("recusa roteiro sem pergunta", () => {
    expect(validarParaPublicar(base({ passos: [] }), ctx()).map((e) => e.code)).toEqual(["sem_pergunta"]);
  });

  it("recusa dois passos gravando o mesmo campo", () => {
    const r = base({ passos: [pergunta("p1", "cidade"), pergunta("p2", "cidade")] });
    expect(validarParaPublicar(r, ctx()).map((e) => e.code)).toEqual(["campo_repetido"]);
  });

  it("recusa o encadeamento que volta ao próprio roteiro (A → B → A)", () => {
    const r = base({ ao_finalizar: { tipo: "proximo_fluxo", fluxo: "B" } });
    const erros = validarParaPublicar(r, ctx([["B", "Roteiro B", "A"]]));
    expect(erros.map((e) => e.code)).toEqual(["roteiro_em_ciclo"]);
    expect(erros[0]!.message).toContain("Roteiro B");
  });

  it("aceita a cadeia que termina", () => {
    const r = base({ ao_finalizar: { tipo: "proximo_fluxo", fluxo: "B" } });
    expect(validarParaPublicar(r, ctx([["B", "Roteiro B", null]]))).toEqual([]);
  });

  it("uma cadeia de outros roteiros que gira sem passar por aqui não trava a publicação", () => {
    const r = base({ ao_finalizar: { tipo: "proximo_fluxo", fluxo: "B" } });
    expect(validarParaPublicar(r, ctx([["B", "B", "C"], ["C", "C", "B"]]))).toEqual([]);
  });
});
