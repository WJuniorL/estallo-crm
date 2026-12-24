import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { config } from "@/proxy";

const html = readFileSync("public/landing.html", "utf8");

// A troca de logos (20/12/2026) deixou `<img src="width=…">` na landing: a logo do topo
// ficou quebrada em produção com todos os gates verdes. Cada <img> precisa de um src que
// aponte para um arquivo que existe.
describe("public/landing.html", () => {
  it("toda <img> local aponta para um arquivo que existe", () => {
    const imgs = [...html.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);
    expect(imgs.length).toBeGreaterThan(0);
    for (const tag of imgs) {
      const src = /\ssrc="([^"]*)"/.exec(tag)?.[1];
      expect(src, tag).toBeTruthy();
      if (!/^(https?:|data:)/.test(src!)) expect(existsSync(`public/${src}`), tag).toBe(true);
    }
  });

  // Quem abre a landing não tem sessão: arquivo que o proxy intercepta vira 307 para
  // /login. Foi o que acontecia com todo `.woff2` de `public/`.
  it("fontes e script existem e são servidos sem passar pelo proxy", () => {
    const arquivos = [...html.matchAll(/\/landing\/(?:fonts\/[\w.-]+|[\w.-]+\.js)/g)].map(
      (m) => m[0],
    );
    expect(arquivos.length).toBeGreaterThanOrEqual(3);
    const proxy = new RegExp(`^${config.matcher[0]}$`);
    expect(proxy.test("/app")).toBe(true);
    for (const a of arquivos) {
      expect(existsSync(`public${a}`), a).toBe(true);
      expect(proxy.test(a), a).toBe(false);
    }
  });
});
