/**
 * As guardas de `lib/permissoes/servidor.ts` que a revisão de segurança pediu: `resource` sem classificação recusa
 * quem tem recorte (falha fechada), e automação só é criada ou alterada por quem alcança a empresa inteira.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import { calcularPermissao, type EntradaDaPermissao } from "@/lib/permissoes/efetiva";

let permissao: ReturnType<typeof calcularPermissao> | null = null;
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ rpc: async () => ({ data: permissao, error: null }) }),
}));
vi.mock("@/lib/audit", () => ({ audit: vi.fn() }));

import { exigirAlcanceParaAutomacao, recusaDoRecorte } from "@/lib/permissoes/servidor";

const ORG = "11111111-1111-4111-8111-111111111111";
const user = { id: "u1", idioma: "pt-BR" } as never;
const comoGerente = (e: Partial<EntradaDaPermissao>) =>
  (permissao = calcularPermissao({ papel: "manager", departamento: null, ajuste: null, modo: null, ...e }));

beforeEach(() => {
  permissao = null;
});

describe("recusaDoRecorte", () => {
  it("resource sem classificação: passa sem recorte, recusa com recorte", async () => {
    comoGerente({});
    expect(await recusaDoRecorte(ORG, { min: "manager", resource: "inventado_agora", user })).toBeNull();
    comoGerente({ departamento: { canais: ["c1"] } });
    expect((await recusaDoRecorte(ORG, { min: "manager", resource: "inventado_agora", user }))?.status).toBe(403);
  });
});

describe("exigirAlcanceParaAutomacao", () => {
  it("sem recorte, ou com recorte que alcança tudo: passa", async () => {
    comoGerente({});
    expect(await exigirAlcanceParaAutomacao(ORG, user)).toBeNull();
    comoGerente({ departamento: { recursos: { agentes: { visibilidade: "nenhum" } } } });
    expect(await exigirAlcanceParaAutomacao(ORG, user)).toBeNull();
  });

  it("canal, funil ou visibilidade limitada: 403", async () => {
    for (const departamento of [
      { canais: ["c1"] },
      { funis: ["p1"] },
      { recursos: { conversas: { visibilidade: "meus" as const } } },
      { recursos: { contatos: { visibilidade: "nenhum" as const } } },
    ]) {
      comoGerente({ departamento });
      expect((await exigirAlcanceParaAutomacao(ORG, user))?.status, JSON.stringify(departamento)).toBe(403);
    }
  });
});
