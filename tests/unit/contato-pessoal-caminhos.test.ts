import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { aplicarRespostaNaCampanha } from "@/lib/campanhas/resposta";

/**
 * OS 12 CAMINHOS CALAM PARA PESSOAL (spec 21, etapa 10 — critério 6).
 *
 * Cada caminho que reage a mensagem nova ignora pessoal (`skipped`, sem
 * efeito). Caminhos 11 (MCP) e 12 (ligação) são da fatia 3; o caminho 2
 * (realtime do inbox) é consequência da etapa 7 — a invalidação chega e a
 * lista filtrada não mostra nada.
 *
 * ─── SABOTAGEM (prova no CI) ───────────────────────────────────────────────
 * - Ligar qualquer efeito de volta: o caso daquele caminho cai (a spec pede
 *   literalmente isso — um caso por caminho).
 * Linha para reverter: o arquivo citado em cada `describe`.
 */

const RAIZ = process.cwd();
const fonte = (...partes: string[]) => fs.readFileSync(path.join(RAIZ, ...partes), "utf8");
const semComentarios = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const ORG = "11111111-1111-4111-8111-111111111111";
const CONTATO = "22222222-2222-4222-8222-222222222222";

describe("caminho 1 — alerta no navegador não entrega aviso", () => {
  it("o hook pula o entregarAviso quando o contato é pessoal", () => {
    const src = semComentarios(fonte("hooks", "notifications", "useInboundMessageAlerts.ts"));
    expect(src).toMatch(/pessoal/);
    expect(src).toMatch(/if \(bits\.pessoal\) return;/);
  });
});

describe("caminho 2 — realtime do inbox é consequência da lista (etapa 7)", () => {
  it("a lista filtrada não mostra nada quando a invalidação chega", () => {
    const src = semComentarios(fonte("app", "api", "v1", "conversations", "_handler.ts"));
    expect(src).toMatch(/\.not\("contact_id",\s*"in"/);
  });
});

describe("caminho 3 — push no celular pula pessoal", () => {
  it("handleInbound devolve skipped/contato_pessoal", () => {
    const src = semComentarios(fonte("lib", "notifications", "push.handler.ts"));
    expect(src).toMatch(/is_personal/);
    expect(src).toMatch(/detail:\s*"contato_pessoal"/);
  });
});

// Caminhos 4 e 5 (follow-up quente e morno) eram do motor Follow-up, removido: o motor de Regras
// calar para pessoal está em `lib/automation/contato-pessoal-no-motor.test.ts`.

describe("caminho 6 — campanha não carimba resposta de pessoal", () => {
  interface EloLeitura {
    eq(coluna: string, valor: unknown): EloLeitura;
    maybeSingle(): Promise<{ data: unknown; error: null }>;
  }
  function banco(pessoal: boolean) {
    const q: EloLeitura = {
      eq: () => q,
      async maybeSingle() {
        return { data: { is_personal: pessoal }, error: null };
      },
    };
    return { from: () => ({ select: () => q }) } as never;
  }

  it("pessoal devolve {atribuiu:false, optOut:0} sem tocar em recipients", async () => {
    const r = await aplicarRespostaNaCampanha(banco(true), {
      organizationId: ORG,
      contactId: CONTATO,
      recebidoEm: new Date(),
    });
    expect(r).toEqual({ atribuiu: false, optOut: 0 });
  });

  it("fecharPorOptOut continua lendo is_blocked (pessoal não é STOP)", () => {
    const src = semComentarios(fonte("lib", "campanhas", "resposta.ts"));
    expect(src).toMatch(/is_blocked/);
  });
});

describe("caminho 8 — webhook/automação não casa evento de pessoal", () => {
  it("runAutomationForEvent pula com skipped/contato_pessoal", () => {
    const src = semComentarios(fonte("lib", "automation", "engine.ts"));
    expect(src).toMatch(/detail:\s*"contato_pessoal"/);
  });
});

describe("caminho 9 — distribuição não distribui pessoal", () => {
  it("processEvent marca skipped_contato_pessoal após ler a conversa", () => {
    const src = semComentarios(fonte("lib", "routing", "worker.ts"));
    expect(src).toMatch(/skipped_contato_pessoal/);
  });
});

describe("caminho 10 — métricas não somam pessoal", () => {
  it("uso da plataforma exclui mensagens de pessoal", () => {
    const src = semComentarios(
      fonte("app", "api", "v1", "admin", "usage", "route.ts"),
    );
    expect(src).toMatch(/rpc\("fn_admin_uso"/);
    // A soma é do banco (migration 0736); o comportamento é provado em
    // tests/invariants/otis-plataforma.test.ts.
    const sql = fonte("supabase", "baseline.sql");
    const fn = sql.slice(sql.lastIndexOf("create or replace function public.fn_admin_uso("));
    expect(fn.slice(0, fn.indexOf("$$;"))).toMatch(/k\.is_personal is not true/);
  });

  it("opt-out da campanha conta opted_out_at (que pessoal nunca carimba)", () => {
    const src = semComentarios(
      fonte("app", "api", "v1", "campaigns", "[id]", "metrics", "route.ts"),
    );
    expect(src).toMatch(/opted_out_at !== null/);
    expect(src).not.toMatch(/personal/);
  });
});
