import { describe, expect, it } from "vitest";

import casos from "./casos-de-resposta.json";
import { classificarNota, interpretarResposta } from "./interpretar";

describe("interpretarResposta", () => {
  for (const c of casos) {
    it(JSON.stringify(c.texto), () => {
      const r = interpretarResposta(c.texto);
      expect(r === null ? null : { nota: r.nota, resto: r.resto }).toEqual(
        c.nota === null ? null : { nota: c.nota, resto: c.resto },
      );
    });
  }
});

describe("classificarNota", () => {
  it("promotor 9–10, neutro 7–8, detrator 0–6", () => {
    expect([10, 9, 8, 7, 6, 0].map(classificarNota)).toEqual([
      "promotor",
      "promotor",
      "neutro",
      "neutro",
      "detrator",
      "detrator",
    ]);
  });
});
