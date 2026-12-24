import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { razaoDeContraste } from "@/lib/branding/contraste";
import { NEUTROS_DE_SAIDA } from "@/lib/branding/saida";

import {
  ACCENT_DO_PRODUTO,
  CORES_DO_EMAIL,
  CORES_DO_EMAIL_NO_ESCURO,
  barra,
  botao,
  montarFolha,
  painel,
  titulo,
  type FolhaDoEmail,
} from "./base";

const MARCA = { nome: "Acme & Cia", logoUrl: null };
const LOGO = { claro: "https://crm.test/assets/logo-colorida.png", escuro: "https://crm.test/assets/logo-reversa.png" };
const folha = (o: Partial<FolhaDoEmail> = {}) =>
  montarFolha({ idioma: "pt-BR", titulo: "T", previa: "P", marca: MARCA, corpo: [titulo("T")], rodape: ["r"], ...o });

describe("as cores do e-mail são as do Design System", () => {
  // Cliente de e-mail não resolve `var()`, então o hex é repetido em `base.ts`.
  // Sem este caso, a próxima troca de paleta deixaria os e-mails para trás.
  const css = readFileSync(join(process.cwd(), "app/globals.css"), "utf8");
  const valores = (token: string) => [...css.matchAll(new RegExp(`--color-${token}:\\s*(#[0-9a-f]{6})`, "gi"))].map((m) => m[1]!.toLowerCase());
  const TOKENS = { fundo: "bg", painel: "surface-elevated", superficie: "surface", texto: "text", suave: "text-muted", linha: "border", linhaForte: "border-strong", aviso: "warning", avisoFundo: "warning-bg", erro: "error", erroFundo: "error-bg" } as const;

  it.each(Object.entries(CORES_DO_EMAIL))("claro: %s", (papel, hex) => {
    expect(valores(TOKENS[papel as keyof typeof TOKENS])[0]).toBe(hex);
  });
  it.each(Object.entries(CORES_DO_EMAIL_NO_ESCURO))("escuro: %s", (papel, hex) => {
    expect(valores(TOKENS[papel as keyof typeof TOKENS]).at(-1)).toBe(hex);
  });

  it("todo texto passa de 4,5:1 sobre o fundo em que aparece", () => {
    const n = NEUTROS_DE_SAIDA;
    const e = CORES_DO_EMAIL_NO_ESCURO;
    for (const [frente, fundo] of [
      [n.texto, CORES_DO_EMAIL.superficie], [n.suave, CORES_DO_EMAIL.superficie], [n.texto, n.fundo],
      [n.texto, CORES_DO_EMAIL.avisoFundo], [n.texto, CORES_DO_EMAIL.erroFundo], ["#ffffff", ACCENT_DO_PRODUTO],
      [e.texto, e.fundo], [e.suave, e.fundo], [e.texto, e.painel], [e.texto, e.avisoFundo], [e.texto, e.erroFundo],
    ] as const) {
      expect(razaoDeContraste(frente, fundo), `${frente} sobre ${fundo}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("a folha", () => {
  it("troca o logo no tema escuro sem repetir a imagem", () => {
    const html = folha({ logo: LOGO });
    expect(html.match(/<img/g)).toHaveLength(1);
    expect(html).toContain(`<source srcset="${LOGO.escuro}" media="(prefers-color-scheme: dark)">`);
  });

  it("o logo da marca vence o do produto; sem versão escura, a faixa fica branca", () => {
    const html = folha({ marca: { nome: "Acme", logoUrl: "https://cdn.test/a.png" }, logo: LOGO });
    expect(html).toContain('src="https://cdn.test/a.png"');
    expect(html).not.toContain("logo-colorida");
    expect(html).not.toContain('class="e-topo"');
  });

  it("sem logo nenhum, o nome da marca escapado", () => {
    const html = folha();
    expect(html).not.toContain("<img");
    expect(html).toContain("Acme &amp; Cia");
  });

  it("nenhum recurso externo além do logo — nem fonte, nem script", () => {
    // Fonte de terceiro entregaria o IP de quem abre, titular de LGPD incluído.
    const html = folha({ logo: LOGO });
    expect(html).not.toMatch(/@import|@font-face|<link|<script|url\(/i);
    expect([...html.matchAll(/https?:\/\/[^/"]+/g)].every((m) => m[0] === "https://crm.test")).toBe(true);
  });

  it("continua inteira sem comentário condicional — o GoTrue os apaga", () => {
    const html = folha({ logo: LOGO }).replace(/<!--[\s\S]*?-->/g, "");
    expect(html).toContain('width="600"');
    expect(html).toContain("table-layout:fixed");
  });
});

describe("as peças", () => {
  it("o botão tem o respiro na célula, que é onde o Outlook o enxerga", () => {
    const html = botao({ rotulo: "Ir <já>", href: "https://x.test/", marca: { accent: "#336699", accentFg: "#ffffff" } });
    expect(html).toContain("mso-padding-alt:14px 28px");
    expect(html).toContain('bgcolor="#336699"');
    expect(html).toContain("Ir &lt;já&gt;");
  });

  it("o painel usa o fundo do tom", () => {
    expect(painel("x", "erro")).toContain(CORES_DO_EMAIL.erroFundo);
    expect(painel("x")).toContain(NEUTROS_DE_SAIDA.fundo);
  });

  it("a barra não passa de 100% e muda de tom ao estourar", () => {
    expect(barra(80, "#336699")).toContain('width="80%"');
    const cheia = barra(140, "#336699");
    expect(cheia).toContain('width="100%"');
    expect(cheia).toContain(CORES_DO_EMAIL.erro);
  });
});
