import { describe, expect, it } from "vitest";
import { IDS_POR_LOTE, buscaEmLotes, buscaTodasAsPaginas } from "./em-lotes";

const ids = (n: number) => Array.from({ length: n }, (_, i) => `id-${i}`);

describe("buscaEmLotes", () => {
  it("lista vazia não consulta nada", async () => {
    let chamadas = 0;
    const r = await buscaEmLotes([], async () => {
      chamadas++;
      return { data: [], error: null };
    });
    expect(r).toEqual({ data: [], error: null });
    expect(chamadas).toBe(0);
  });

  it("nenhum lote passa do teto e todos os ids chegam, na ordem", async () => {
    // 415: o funil real que parou de abrir.
    const vistos: string[][] = [];
    const r = await buscaEmLotes(ids(415), async (lote) => {
      vistos.push(lote);
      return { data: lote, error: null };
    });
    expect(vistos.every((l) => l.length <= IDS_POR_LOTE)).toBe(true);
    expect(vistos).toHaveLength(Math.ceil(415 / IDS_POR_LOTE));
    expect(r.data).toEqual(ids(415));
    expect(r.error).toBeNull();
  });

  it("erro em qualquer lote vira erro do todo, não resultado parcial", async () => {
    const r = await buscaEmLotes(ids(250), async (lote) =>
      lote[0] === `id-${IDS_POR_LOTE}`
        ? { data: null, error: { message: "fetch failed" } }
        : { data: lote, error: null },
    );
    expect(r).toEqual({ data: [], error: { message: "fetch failed" } });
  });
});

describe("buscaTodasAsPaginas", () => {
  const tudo = ["a", "b", "c", "d", "e"];
  const ate = (max: number) => async (depois: string | null) => ({
    data: tudo.filter((x) => depois === null || x > depois).slice(0, max),
    error: null,
  });

  it("segue até a página vazia, mesmo com páginas curtas", async () => {
    expect(await buscaTodasAsPaginas((x: string) => x, ate(2))).toEqual({ data: tudo, error: null });
  });

  it("erro numa página vira erro do todo", async () => {
    const r = await buscaTodasAsPaginas((x: string) => x, async (depois) =>
      depois ? { data: null, error: { message: "fetch failed" } } : { data: ["a"], error: null },
    );
    expect(r).toEqual({ data: [], error: { message: "fetch failed" } });
  });

  it("consulta que ignora a chave é erro, e não laço sem fim", async () => {
    const r = await buscaTodasAsPaginas((x: string) => x, async () => ({ data: ["a"], error: null }));
    expect(r.error?.message).toBe("a paginação não avançou");
  });
});
