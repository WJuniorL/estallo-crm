/** O RETRATO DA INSTALAÇÃO — a peça que decide o que o wizard afirma. */
import { describe, expect, it } from "vitest";

import { lerRetratoDaInstalacao } from "@/lib/instalacao/retrato";

type Linha = Record<string, unknown>;

/**
 * Um dobro do client que responde por TABELA e respeita os filtros que o retrato
 * usa — sem isso um caso "passa" por o dobro devolver a mesma linha para toda
 * consulta, que é o teste que nunca vermelheia.
 */
function clientFalso(tabelas: Record<string, Linha[]>) {
  function consulta(nome: string) {
    let linhas = [...(tabelas[nome] ?? [])];
    const api: Record<string, unknown> = {
      select: () => api,
      order: () => api,
      eq: (col: string, val: unknown) => {
        linhas = linhas.filter((l) => l[col] === val);
        return api;
      },
      is: (col: string, val: unknown) => {
        linhas = linhas.filter((l) => (val === null ? l[col] == null : l[col] === val));
        return api;
      },
      not: (col: string, _op: string, val: unknown) => {
        linhas = linhas.filter((l) => (val === null ? l[col] != null : l[col] !== val));
        return api;
      },
      // `limit` é encadeável: o retrato usa `.limit(1).maybeSingle()` num lugar
      // e `.limit(5)` seguido de `await` noutro.
      limit: (n: number) => {
        linhas = linhas.slice(0, n);
        return api;
      },
      maybeSingle: () => Promise.resolve({ data: linhas[0] ?? null, error: null }),
    };
    // `await` direto na consulta (sem limit/maybeSingle) também resolve.
    (api as { then: unknown }).then = (r: (v: unknown) => unknown) =>
      r({ data: linhas, error: null });
    return api;
  }
  return { from: (nome: string) => consulta(nome) } as never;
}

const ORG = "11111111-1111-4111-8111-111111111111";

function tabelas(): Record<string, Linha[]> {
  return {
    organizations: [{ id: ORG, display_name: "Minha Empresa", settings: {} }],
    crm_pipelines: [{ organization_id: ORG, id: "f1", name: "Pedidos", is_default: true, is_archived: false }],
  };
}

const SEM_AMBIENTE = { NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321" };

const retrato = (ambiente: Record<string, string>) =>
  lerRetratoDaInstalacao({ supabase: clientFalso(tabelas()), orgId: ORG, ambiente });

describe("o retrato da instalação", () => {
  it("com a chave da instalação, a IA está configurada", async () => {
    const r = await retrato({ ...SEM_AMBIENTE, OPENAI_API_KEY: "sk-proj-xxx" });
    expect(r.inteligencia).toEqual({ configurada: true });
  });

  it("chave de outro fornecedor não serve ao motor em vigor", async () => {
    const r = await retrato({ ...SEM_AMBIENTE, ANTHROPIC_API_KEY: "sk-ant-xxx" });
    expect(r.inteligencia).toEqual({ configurada: false });
  });

  it("o nome placeholder do instalador é reconhecido como 'ainda sem nome'", async () => {
    const r = await retrato(SEM_AMBIENTE);
    expect(r.empresa.aindaSemNomeProprio).toBe(true);
  });
});
