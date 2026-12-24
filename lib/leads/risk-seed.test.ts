import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it } from "vitest";

import { IDS_POR_LOTE, LINHAS_POR_PAGINA } from "@/lib/supabase/em-lotes";

import { calculaBucketsAtuais } from "./risk-seed";
import { observaTravessias } from "./risk-worker";

/**
 * O radar de uma organização grande parou de funcionar: a consulta levava todos
 * os contatos numa URL só e, perto de 415, passava dos 16 KB de cabeçalho que o
 * Node aceita. O dublê impõe os dois tetos reais — ids por consulta e linhas por
 * resposta —, então tirar o lote ou a paginação deixa estes casos vermelhos.
 */
const ORG = "org-1";
const AGORA = new Date("2026-12-24T12:00:00.000Z");
const PARADO = "2026-12-01T12:00:00.000Z";
const TOTAL = LINHAS_POR_PAGINA + 200;
const n = (i: number) => String(i).padStart(5, "0");

type Linha = Record<string, unknown>;
let tabelas: Record<string, Linha[]>;
let falhaEm: string | null;
let inseridos: string[];

function banco(): SupabaseClient {
  return {
    rpc: async () => ({ data: null, error: null }),
    from: (tabela: string) => {
      let linhas = [...(tabelas[tabela] ?? [])];
      let erro = falhaEm === tabela ? { message: "indisponível" } : null;
      const resposta = () => ({ data: erro ? null : linhas.slice(0, LINHAS_POR_PAGINA), error: erro });
      const q = {
        select: () => q,
        eq: (c: string, v: unknown) => ((linhas = linhas.filter((l) => l[c] === v)), q),
        gt: (c: string, v: string) => ((linhas = linhas.filter((l) => String(l[c]) > v)), q),
        in: (c: string, v: unknown[]) => {
          if (v.length > IDS_POR_LOTE) erro = { message: "UND_ERR_HEADERS_OVERFLOW" };
          linhas = linhas.filter((l) => v.includes(l[c]));
          return q;
        },
        order: () => q,
        limit: () => q,
        insert: () => (inseridos.push(tabela), (linhas = [{ id: `${tabela}-novo` }]), q),
        upsert: async (novas: Linha | Linha[]) => {
          tabelas[tabela] = [...(tabelas[tabela] ?? []), ...[novas].flat()];
          return { error: null };
        },
        maybeSingle: async () => ({ data: linhas[0] ?? null, error: erro }),
        then: (res: (v: unknown) => unknown) => Promise.resolve(resposta()).then(res),
      };
      return q;
    },
  } as unknown as SupabaseClient;
}

beforeEach(() => {
  falhaEm = null;
  inseridos = [];
  tabelas = {
    crm_leads: Array.from({ length: TOTAL }, (_, i) => ({
      id: `lead-${n(i)}`,
      organization_id: ORG,
      status: "open",
      stage_id: null,
      contact_id: `contato-${n(i)}`,
      last_activity_at: PARADO,
      created_at: PARADO,
    })),
    cron_jobs: [
      {
        organization_id: ORG,
        kind: "at",
        enabled: true,
        contact_id: `contato-${n(TOTAL - 1)}`,
        next_run_at: "2026-12-30T12:00:00.000Z",
      },
    ],
  };
});

describe("risco numa organização grande", () => {
  it("avalia todos os negócios, e o follow-up do último contato é visto", async () => {
    const estados = await calculaBucketsAtuais(banco(), ORG, AGORA);
    expect(estados).toHaveLength(TOTAL);
    expect(estados.at(-1)?.bucket).toBe("em_voo");
    expect(estados[0]?.bucket).toBe("critico");
  });

  it("follow-up ilegível é erro, e não 'sem follow-up'", async () => {
    falhaEm = "cron_jobs";
    await expect(calculaBucketsAtuais(banco(), ORG, AGORA)).rejects.toThrow("follow-ups");
  });

  it("a estreia grava em silêncio: um aviso, nenhuma proposta e nenhuma linha na timeline", async () => {
    const r = await observaTravessias(banco(), ORG, AGORA);
    expect(r).toMatchObject({ avaliados: TOTAL, travessias: 0, esfriaram: 0, propostas: 0 });
    expect(tabelas.crm_lead_risk_states).toHaveLength(TOTAL);
    expect(inseridos).toEqual(["agent_inbox_items"]);

    // A passada seguinte lê TODOS os estados: além da milésima linha, eles
    // pareceriam nunca gravados e esfriariam outra vez.
    expect(await observaTravessias(banco(), ORG, AGORA)).toMatchObject({ avaliados: TOTAL, travessias: 0 });
  });
});
