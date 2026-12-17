// @vitest-environment node
import * as fs from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_APP_NAME, branding } from "@/lib/branding";
import { marcaDaPlataforma } from "@/lib/branding/plataforma";
import { REGUA_DO_PRODUTO } from "@/lib/branding/regua-do-produto";
import { razaoDeContraste } from "@/lib/branding/contraste";
import { buttonVariants } from "@/components/ui/button";
import { GRAUS } from "@/lib/branding/rampa";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("identidade fixa do SaaS", () => {
  it("o ambiente legado não altera a identidade pública", () => {
    vi.stubEnv("APP_NAME", "Outra plataforma");
    vi.stubEnv("APP_LOGO_URL", "https://example.test/outra.svg");
    expect(branding().name).toBe(DEFAULT_APP_NAME);
    expect(marcaDaPlataforma().name).toBe(DEFAULT_APP_NAME);
    expect(marcaDaPlataforma().logoUrl).toBeNull();
    expect(marcaDaPlataforma().cor).toBeNull();
  });
  it.each(["claro", "escuro"] as const)("texto de ação permanece legível no tema %s", (tema) => {
    // O botão usa os tokens `--ui-action-*` (Design System v2): confere que a classe aponta
    // para eles, que o tema os liga aos graus esperados e mede o par realmente pintado.
    const css = fs.readFileSync("app/estallo-tokens.css", "utf8");
    const bloco = css
      .split(tema === "claro" ? ":root {" : '[data-theme="dark"] {')[1]!
      .split("}")[0]!;
    const ref = (t: string) => bloco.match(new RegExp(`--ui-${t}:\\s*([^;]+);`))?.[1]?.trim();
    const grau = (v?: string) => {
      const m = v?.match(/^var\(--color-accent-(\d+)\)$/);
      return m
        ? REGUA_DO_PRODUTO.rampaDoProduto[GRAUS.findIndex((g) => String(g) === m[1])]!
        : undefined;
    };
    const fgEscuro = "#101820"; // --color-neutral-950 no escuro (globals.css)
    const fg = tema === "claro" ? "#ffffff" : fgEscuro;
    expect(ref("action-fg")).toBe(
      tema === "claro" ? "var(--color-accent-fg)" : "var(--color-neutral-950)",
    );
    for (const variant of ["default", "primary"] as const) {
      const classes = buttonVariants({ variant });
      expect(classes).toContain("text-(--ui-action-fg)");
      for (const estado of ["action-bg", "action-hover", "action-active"]) {
        const fundo = grau(ref(estado));
        expect(fundo, `${tema}: --ui-${estado} deve ser um grau do accent`).toBeDefined();
        expect(razaoDeContraste(fundo!, fg), `${variant}, ${estado}`).toBeGreaterThanOrEqual(4.5);
      }
    }
    // Destrutivo: `--color-error` muda por tema (globals.css), então o texto também muda.
    const erro = tema === "claro" ? "#bc3038" : "#ff8e95";
    const textoDoErro = tema === "claro" ? "#ffffff" : fgEscuro;
    expect(ref("action-danger-fg")).toBe(tema === "claro" ? "#ffffff" : "var(--color-neutral-950)");
    expect(razaoDeContraste(erro, textoDoErro)).toBeGreaterThanOrEqual(4.5);
  });
});
