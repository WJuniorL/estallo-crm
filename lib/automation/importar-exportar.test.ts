import { describe, expect, it } from "vitest";

import { exportarAutomacoes, lerAutomacoes } from "./importar-exportar";

const regra = {
  name: "Boas-vindas",
  trigger_event: "lead.created",
  conditions: [],
  actions: [{ type: "add_tag", config: { tags: ["novo"] } }],
};

describe("importar e exportar automações", () => {
  it("o que sai entra de volta, sem id nem estado", () => {
    const texto = exportarAutomacoes([{ ...regra, id: "x", is_active: true } as never]);
    expect(texto).not.toContain("is_active");
    expect(texto).not.toContain('"id"');
    const { validas, erros } = lerAutomacoes(texto);
    expect(erros).toEqual([]);
    expect(validas).toHaveLength(1);
    expect(validas[0]?.name).toBe("Boas-vindas");
  });

  it("recusa JSON que não é nosso, e diz o porquê", () => {
    expect(lerAutomacoes("{{").erros[0]).toMatch(/JSON/);
    expect(lerAutomacoes(JSON.stringify({ a: 1 })).erros[0]).toMatch(/exportação/);
  });

  it("aceita as válidas e nomeia as que o schema recusa, sem derrubar o lote", () => {
    const texto = JSON.stringify({
      formato: "estallo-automacoes",
      versao: 1,
      automacoes: [regra, { name: "Quebrada", trigger_event: "nao.existe", actions: [] }],
    });
    const { validas, erros } = lerAutomacoes(texto);
    expect(validas).toHaveLength(1);
    expect(erros).toHaveLength(1);
    expect(erros[0]).toMatch(/^Quebrada:/);
  });
});
