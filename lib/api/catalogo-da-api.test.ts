import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { AREAS } from "@/app/app/settings/api-tokens/_components/permissoes";
import {
  ENDPOINTS,
  ERROS_COMUNS,
  exemploEmCurl,
  exemploEmJavaScript,
  GRUPOS,
  PERMISSOES,
} from "@/lib/api/catalogo-da-api";
import { ESCOPOS_DE_PERMISSAO } from "@/lib/api/escopos";
import { isPublicPath } from "@/lib/auth/public-paths";
import { DICIONARIO } from "@/lib/i18n/dicionario";

/**
 * A documentação pública e as rotas são duas cópias do mesmo contrato: aqui uma confere a outra.
 * Rota que passa a aceitar token sem entrar no catálogo reprova, e o contrário também.
 */
const RAIZ = join(process.cwd(), "app", "api", "v1");
const UUID = "5b0c7f0e-3a8e-4a53-9f0a-0c7a4d1e2b11";
const EN = JSON.parse(readFileSync("lib/i18n/traducoes/en.json", "utf8")) as Record<string, string>;

interface Rota {
  metodo: string;
  escopos: string[];
  nivel: string;
}

/** Todo handler que aceita token e que o proxy deixa passar, por caminho documentável. */
function rotasPorToken(): Map<string, Rota> {
  const achadas = new Map<string, Rota>();
  for (const arquivo of readdirSync(RAIZ, { recursive: true, encoding: "utf8" })) {
    const rel = arquivo.replaceAll("\\", "/");
    if (!rel.endsWith("route.ts")) continue;
    const fonte = readFileSync(join(RAIZ, arquivo), "utf8");
    if (!fonte.includes("resolveAuthDual(")) continue;
    const caminho = `/api/v1/${rel.replace(/\/route\.ts$/, "")}`
      .replace("[vid]", "{version_id}")
      .replace(/\[(\w+)\]/g, "{$1}");
    if (!isPublicPath(caminho.replace(/\{\w+\}/g, UUID))) continue;
    const partes = fonte.split(/export async function (GET|POST|PATCH|PUT|DELETE)\b/).slice(1);
    for (let i = 0; i < partes.length; i += 2) {
      const opcoes = /resolveAuthDual\(req, \{([\s\S]*?)\}\)/.exec(partes[i + 1]!)?.[1];
      if (!opcoes) continue;
      const papel = (nome: string) => new RegExp(`\\b${nome}: "(\\w+)"`).exec(opcoes)?.[1];
      achadas.set(`${partes[i]} ${caminho}`, {
        metodo: partes[i]!,
        escopos: [.../\bscope: (.+),/.exec(opcoes)![1]!.matchAll(/"([^"]+)"/g)].map((m) => m[1]!),
        nivel: papel("tokenRole") ?? papel("role")!,
      });
    }
  }
  return achadas;
}

const ROTAS = rotasPorToken();
const chave = (e: { metodo: string; caminho: string }) => `${e.metodo} ${e.caminho}`;

describe("catálogo da API pública", () => {
  it("documenta exatamente as rotas que aceitam token", () => {
    expect(ROTAS.size).toBeGreaterThan(10);
    expect(ENDPOINTS.map(chave).sort()).toEqual([...ROTAS.keys()].sort());
  });

  it.each(ENDPOINTS.map((e) => [chave(e), e] as const))(
    "%s: permissão e nível são os do código",
    (nome, e) => {
      const rota = ROTAS.get(nome)!;
      expect([...e.escopos].sort()).toEqual([...rota.escopos].sort());
      expect(e.nivel).toBe(rota.nivel);
    },
  );

  it("toda permissão oferecida é cobrada por alguma rota, e toda permissão existente é oferecida", () => {
    const cobradas = new Set([...ROTAS.values()].flatMap((r) => r.escopos));
    // Escopo extra, conferido dentro do envio (`SCOPE_EM_NOME_DE`).
    if (readFileSync(join(RAIZ, "messages", "route.ts"), "utf8").includes('"messages:on_behalf"')) {
      cobradas.add("messages:on_behalf");
    }
    expect([...ESCOPOS_DE_PERMISSAO].sort()).toEqual([...cobradas].sort());
    expect(AREAS.flatMap((a) => a.permissoes.map((p) => p.id)).sort()).toEqual(
      [...cobradas].sort(),
    );
  });

  it("a página pública abre sem sessão, e nada abaixo dela vem de carona", () => {
    expect(isPublicPath("/developer/documentation")).toBe(true);
    expect(isPublicPath("/developer")).toBe(false);
    expect(isPublicPath("/developer/documentation/interno")).toBe(false);
  });

  it("os exemplos levam a chave no cabeçalho, com o método e o endereço da rota", () => {
    for (const e of ENDPOINTS) {
      for (const exemplo of [exemploEmCurl(e), exemploEmJavaScript(e)]) {
        expect(exemplo).toContain("Authorization");
        expect(exemplo).not.toMatch(/\{\w+\}|undefined/);
        if (e.metodo !== "GET") expect(exemplo).toContain(e.metodo);
      }
    }
  });

  it("todo texto do catálogo tem espanhol e inglês", () => {
    const textos = [
      ...ERROS_COMUNS.map((e) => e.quando),
      ...Object.values(PERMISSOES),
      ...GRUPOS.flatMap((g) => [g.titulo, g.descricao]),
      ...ENDPOINTS.flatMap((e) => [
        e.titulo,
        e.descricao,
        ...e.parametros.map((p) => p.descricao),
        ...e.erros.map((erro) => erro.quando),
      ]),
    ];
    expect(textos.filter((texto) => !DICIONARIO[texto]?.es || !EN[texto])).toEqual([]);
  });
});
