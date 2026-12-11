/**
 * Grupo e Otis ficam fora de tudo JUNTOS. Quem compara `kind` com um dos dois
 * sozinho deixa o outro passar — use `ehContatoTecnico` ou `.eq("kind","person")`.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { ehContatoTecnico } from "@/lib/contacts/kind";

function fontes(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return e.name === "node_modules" ? [] : fontes(p);
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [p] : [];
  });
}

describe("a cerca do contato técnico é uma só", () => {
  it("os dois tipos técnicos respondem sim; pessoa responde não", () => {
    expect(ehContatoTecnico("whatsapp_group")).toBe(true);
    expect(ehContatoTecnico("otis")).toBe(true);
    expect(ehContatoTecnico("person")).toBe(false);
    expect(ehContatoTecnico(null)).toBe(false);
  });

  it("ninguém compara com 'whatsapp_group' por fora do helper", () => {
    const furos = ["app", "lib", "workers", "components", "hooks"]
      .flatMap(fontes)
      .filter((p) => !p.replaceAll("\\", "/").endsWith("lib/contacts/kind.ts"))
      .filter((p) => /[=!]==?\s*["']whatsapp_group["']/.test(readFileSync(p, "utf8")));
    expect(furos).toEqual([]);
  });
});
