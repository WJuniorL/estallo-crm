import { describe, expect, it } from "vitest";

import { montarRoteirosDoContato } from "./do-contato";

const GRAFO = {
  passos: [
    { id: "c1", tipo: "pergunta", key: "nome_completo", label: "Nome completo", type: "text", required: true, permite_correcao: true },
    { id: "c2", tipo: "pergunta", key: "cpf", label: "CPF", type: "cpf", required: true, permite_correcao: true },
  ],
};

describe("montarRoteirosDoContato (o que a ficha mostra)", () => {
  it("rótulo e valor na ordem das perguntas; o que falta vem nulo", () => {
    const [r] = montarRoteirosDoContato(
      [{ id: "e1", status: "collecting", started_at: "2026-09-24T10:00:00Z", completed_at: null, nome: "Cadastro", definition: GRAFO }],
      { nome_completo: "Lia Mendes", outro_campo: "x" },
    );
    expect(r).toEqual({
      execucao_id: "e1",
      nome: "Cadastro",
      status: "collecting",
      iniciado_em: "2026-09-24T10:00:00Z",
      concluido_em: null,
      campos: [
        { key: "nome_completo", label: "Nome completo", valor: "Lia Mendes" },
        { key: "cpf", label: "CPF", valor: null },
      ],
    });
  });

  it("grafo que não é roteiro (ou corrompido) não entra", () => {
    expect(
      montarRoteirosDoContato(
        [{ id: "e1", status: "completed", started_at: "x", completed_at: null, nome: "X", definition: { nodes: [] } }],
        {},
      ),
    ).toEqual([]);
  });
});
