/**
 * As regras do NPS que vivem na ESTRUTURA do código, não numa função.
 *
 * O que o banco prova (captura da nota sem reabrir, expiração, intervalo) está em
 * `tests/invariants/nps-pos-atendimento.test.ts`. Aqui ficam as duas regras que
 * quem edita o envio quebra sem perceber:
 *
 *  1. NADA no caminho de envio do NPS chama `ensureConversation`: ele abre o
 *     atendimento (`fn_service_begin`) e perguntar "como foi" reabriria a
 *     conversa que acabou de fechar.
 *  2. O carimbo vem ANTES do envio — perguntar duas vezes é pior que não perguntar.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { NPS_CONFIG_PADRAO, npsConfigSchema } from "./config";

const fonte = (caminho: string) => readFileSync(join(process.cwd(), caminho), "utf8");
const semComentarios = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");

const ARQUIVOS_DE_ENVIO = [
  "app/api/v1/cron/nps-pesquisas/route.ts",
  "lib/nps/enviar.ts",
  "lib/nps/resposta.handler.ts",
];

describe("o envio do NPS não reabre a conversa", () => {
  it.each(ARQUIVOS_DE_ENVIO)("%s não usa ensureConversation nem serviceBoundary", (caminho) => {
    const codigo = semComentarios(fonte(caminho));
    expect(codigo).not.toMatch(/ensureConversation/);
    expect(codigo).not.toMatch(/fn_service_begin/);
    expect(codigo).not.toMatch(/serviceBoundary/);
  });
});

describe("o carimbo vem antes do envio", () => {
  it("o cron grava a linha `enviando` antes de enviar", () => {
    const codigo = semComentarios(fonte("app/api/v1/cron/nps-pesquisas/route.ts"));
    const carimbo = codigo.indexOf('estado: "enviando"');
    const envio = codigo.indexOf("enviarTextoDoNps(\n        admin,");
    expect(carimbo).toBeGreaterThan(0);
    expect(envio).toBeGreaterThan(carimbo);
  });

  it("o handler carimba (`carimbar`) antes de falar", () => {
    const codigo = semComentarios(fonte("lib/nps/resposta.handler.ts"));
    expect(codigo.indexOf("await carimbar(")).toBeLessThan(codigo.indexOf("await falar("));
  });
});

describe("configuração", () => {
  it("o padrão é válido e vem desligado", () => {
    expect(npsConfigSchema.parse(NPS_CONFIG_PADRAO).habilitada).toBe(false);
  });

  it("recusa campo desconhecido e valor fora da faixa", () => {
    expect(npsConfigSchema.safeParse({ ...NPS_CONFIG_PADRAO, organization_id: "x" }).success).toBe(false);
    expect(npsConfigSchema.safeParse({ ...NPS_CONFIG_PADRAO, expira_em_horas: 0 }).success).toBe(false);
    expect(npsConfigSchema.safeParse({ ...NPS_CONFIG_PADRAO, motivo_abaixo_de: 11 }).success).toBe(false);
    expect(npsConfigSchema.safeParse({ ...NPS_CONFIG_PADRAO, texto_pergunta: "   " }).success).toBe(false);
  });
});
