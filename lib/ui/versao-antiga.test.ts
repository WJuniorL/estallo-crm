import { beforeEach, describe, expect, it, vi } from "vitest";

import { podeRecarregarPorVersaoAntiga } from "./versao-antiga";

const chunk = Object.assign(new Error("Failed to load chunk /_next/static/chunks/a.js"), {
  name: "ChunkLoadError",
});
const fabrica = new Error("Module 1 was instantiated, but the module factory is not available.");

beforeEach(() => {
  vi.restoreAllMocks();
  window.sessionStorage.clear();
});

describe("recarga por versão antiga", () => {
  it.each([chunk, fabrica])("recarrega uma vez, e não em laço: $message", (erro) => {
    expect(podeRecarregarPorVersaoAntiga(erro, 1_000_000)).toBe(true);
    expect(podeRecarregarPorVersaoAntiga(erro, 1_005_000)).toBe(false);
  });

  it("volta a recarregar num deploy seguinte", () => {
    expect(podeRecarregarPorVersaoAntiga(chunk, 1_000_000)).toBe(true);
    expect(podeRecarregarPorVersaoAntiga(chunk, 1_000_000 + 60_000)).toBe(true);
  });

  it("erro comum não recarrega a página", () => {
    expect(podeRecarregarPorVersaoAntiga(new TypeError("x is undefined"))).toBe(false);
  });

  it("sem storage não recarrega — não haveria como evitar o laço", () => {
    vi.spyOn(window, "sessionStorage", "get").mockImplementation(() => {
      throw new Error("bloqueado");
    });
    expect(podeRecarregarPorVersaoAntiga(chunk)).toBe(false);
  });
});
