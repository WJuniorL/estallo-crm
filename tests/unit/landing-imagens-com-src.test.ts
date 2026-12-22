import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// A troca de logos (20/12/2026) deixou `<img src="width=…">` na landing: a logo do topo
// ficou quebrada em produção com todos os gates verdes. Cada <img> precisa de um src que
// aponte para um arquivo que existe.
describe("public/landing.html", () => {
  it("toda <img> local aponta para um arquivo que existe", () => {
    const html = readFileSync("public/landing.html", "utf8");
    const imgs = [...html.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);
    expect(imgs.length).toBeGreaterThan(0);
    for (const tag of imgs) {
      const src = /\ssrc="([^"]*)"/.exec(tag)?.[1];
      expect(src, tag).toBeTruthy();
      if (!/^(https?:|data:)/.test(src!)) expect(existsSync(`public/${src}`), tag).toBe(true);
    }
  });
});
