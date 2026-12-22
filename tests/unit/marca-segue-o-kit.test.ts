import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { CORES_DA_MARCA, LOGOTIPO, SIMBOLO } from "@/lib/branding/desenho";

/**
 * O desenho em `lib/branding/desenho.ts` é o do kit "Identidade refinada" guardado em
 * `docs/brand/kit/`? Os retângulos arredondados da matriz viraram caminhos; esta prova rasteriza
 * as duas versões e compara pixel a pixel — conferir só que o arquivo existe não provaria nada.
 */
const KIT = path.join(process.cwd(), "docs/brand/kit/SVG");
const LADO = 662;

async function pixels(svg: string, largura: number, altura: number) {
  return sharp(Buffer.from(svg)).resize(largura, altura).ensureAlpha().raw().toBuffer();
}

function divergencia(a: Buffer, b: Buffer): number {
  let diferentes = 0;
  for (let i = 0; i < a.length; i += 4) {
    const dif =
      Math.abs(a[i]! - b[i]!) +
      Math.abs(a[i + 1]! - b[i + 1]!) +
      Math.abs(a[i + 2]! - b[i + 2]!) +
      Math.abs(a[i + 3]! - b[i + 3]!);
    if (dif > 96) diferentes += 1;
  }
  return diferentes / (a.length / 4);
}

const fill = (papel: string, c: (typeof CORES_DA_MARCA)["escuro" | "claro"]) =>
  papel === "principal" ? c.simbolo : papel === "raio" ? c.raio : c.nome;

describe("a marca do aplicativo segue o kit refinado", () => {
  it("símbolo (colorido, fundo escuro) coincide com 17-estallo-simbolo-colorido.svg", async () => {
    const meu = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${SIMBOLO.viewBox}"><g transform="${SIMBOLO.transform}">${SIMBOLO.paths
      .map((p) => `<path d="${p.d}" fill="${fill(p.papel, CORES_DA_MARCA.escuro)}"/>`)
      .join("")}</g></svg>`;
    const kit = fs.readFileSync(path.join(KIT, "SIMBOLO/17-estallo-simbolo-colorido.svg"), "utf8");
    expect(divergencia(await pixels(meu, LADO, LADO), await pixels(kit, LADO, LADO))).toBeLessThan(
      0.002,
    );
  });

  it("logotipo (oliva e lima · texto noturno) coincide com 27-estallo-horizontal-oliva-lima.svg", async () => {
    const meu = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${LOGOTIPO.viewBox}"><g transform="${LOGOTIPO.transformSimbolo}">${SIMBOLO.paths
      .map((p) => `<path d="${p.d}" fill="${fill(p.papel, CORES_DA_MARCA.claro)}"/>`)
      .join("")}</g><g transform="${LOGOTIPO.transformNome}" fill-rule="evenodd">${LOGOTIPO.paths
      .map((p) => `<path d="${p.d}" fill="${CORES_DA_MARCA.claro.nome}"/>`)
      .join("")}</g></svg>`;
    const kit = fs.readFileSync(
      path.join(KIT, "HORIZONTAL/27-estallo-horizontal-oliva-lima.svg"),
      "utf8",
    );
    expect(divergencia(await pixels(meu, 1185, 335), await pixels(kit, 1185, 335))).toBeLessThan(
      0.002,
    );
  });

  it("logotipo (colorida · texto branco) coincide com 02-estallo-horizontal-colorida-texto-branco.svg", async () => {
    const meu = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${LOGOTIPO.viewBox}"><g transform="${LOGOTIPO.transformSimbolo}">${SIMBOLO.paths
      .map((p) => `<path d="${p.d}" fill="${fill(p.papel, CORES_DA_MARCA.escuro)}"/>`)
      .join("")}</g><g transform="${LOGOTIPO.transformNome}" fill-rule="evenodd">${LOGOTIPO.paths
      .map((p) => `<path d="${p.d}" fill="${CORES_DA_MARCA.escuro.nome}"/>`)
      .join("")}</g></svg>`;
    const kit = fs.readFileSync(
      path.join(KIT, "HORIZONTAL/02-estallo-horizontal-colorida-texto-branco.svg"),
      "utf8",
    );
    expect(divergencia(await pixels(meu, 1185, 335), await pixels(kit, 1185, 335))).toBeLessThan(
      0.002,
    );
  });

  it("controle negativo: a mesma régua reprova um símbolo deslocado", async () => {
    const torto = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${SIMBOLO.viewBox}"><g transform="translate(34 26)">${SIMBOLO.paths
      .map((p) => `<path d="${p.d}" fill="${fill(p.papel, CORES_DA_MARCA.escuro)}"/>`)
      .join("")}</g></svg>`;
    const kit = fs.readFileSync(path.join(KIT, "SIMBOLO/17-estallo-simbolo-colorido.svg"), "utf8");
    expect(
      divergencia(await pixels(torto, LADO, LADO), await pixels(kit, LADO, LADO)),
    ).toBeGreaterThan(0.01);
  });

  it("os SVGs servidos pelo aplicativo são cópias exatas do kit", () => {
    const servido = (nome: string) =>
      fs.readFileSync(path.join(process.cwd(), "public/assets/marca", nome), "utf8");
    const kit = (rel: string) => fs.readFileSync(path.join(KIT, rel), "utf8");
    expect(servido("horizontal-fundo-claro.svg")).toBe(
      kit("HORIZONTAL/27-estallo-horizontal-oliva-lima.svg"),
    );
    expect(servido("horizontal-fundo-escuro.svg")).toBe(
      kit("HORIZONTAL/02-estallo-horizontal-colorida-texto-branco.svg"),
    );
    expect(servido("simbolo-fundo-claro.svg")).toBe(
      kit("SIMBOLO/29-estallo-simbolo-oliva-lima.svg"),
    );
    expect(servido("simbolo-fundo-escuro.svg")).toBe(
      kit("SIMBOLO/17-estallo-simbolo-colorido.svg"),
    );
    expect(servido("vertical-fundo-claro.svg")).toBe(
      kit("VERTICAL/28-estallo-vertical-oliva-lima.svg"),
    );
    expect(servido("vertical-fundo-escuro.svg")).toBe(
      kit("VERTICAL/10-estallo-vertical-colorida-texto-branco.svg"),
    );
  });
});
