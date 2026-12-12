/**
 * A carteira responde "este cliente está atendendo?" — e a resposta tem de vir
 * do agente PUBLICADO, não da existência de um agente qualquer.
 *
 * ─── O que este arquivo guarda ─────────────────────────────────────────────
 *
 * `agent_name` é o único campo desta rota que não é um número de uso, e o modo
 * de falha dele é silencioso: um agente em rascunho (sem `published_version_id`)
 * ou arquivado apareceria na carteira como se estivesse no ar, e o operador
 * diria ao cliente que está tudo funcionando. Por isso os casos cobrem os três
 * estados — publicado, rascunho e arquivado — e a organização errada.
 *
 * O dublê aplica os filtros de verdade: apagar o `.is("archived_at", null)` ou o
 * `.eq(...)` da organização muda o resultado de algum caso abaixo.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

import { audit } from "@/lib/audit";
import { requirePlatformAdmin } from "@/lib/auth/requirePlatformAdmin";
import { createAdminClient } from "@/lib/supabase/admin";

import { GET } from "./route";

vi.mock("@/lib/auth/requirePlatformAdmin", () => ({ requirePlatformAdmin: vi.fn() }));
vi.mock("@/lib/audit", () => ({ audit: vi.fn(async () => undefined) }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));

const USER = "11111111-1111-4111-8111-111111111111";
const ORG_A = "22222222-2222-4222-8222-222222222222";
const ORG_B = "33333333-3333-4333-8333-333333333333";

type Linha = Record<string, unknown>;
type Predicado = (linha: Linha) => boolean;

/** Dublê do client de service role: encadeia, filtra e ORDENA de verdade, e é "thenable". */
function dubleAdmin(tabelas: Record<string, Linha[]>) {
  function consulta(
    tabela: string,
    predicados: Predicado[] = [],
    ordem?: (a: Linha, b: Linha) => number,
  ) {
    const linhas = () => {
      const filtradas = (tabelas[tabela] ?? []).filter((l) => predicados.every((p) => p(l)));
      return ordem ? [...filtradas].sort(ordem) : filtradas;
    };
    const api: Record<string, unknown> = {
      select: () => consulta(tabela, predicados, ordem),
      eq: (coluna: string, valor: unknown) =>
        consulta(tabela, [...predicados, (l) => l[coluna] === valor], ordem),
      is: (coluna: string, valor: unknown) =>
        consulta(tabela, [...predicados, (l) => l[coluna] === valor], ordem),
      not: (coluna: string, _op: string, valor: unknown) =>
        consulta(tabela, [...predicados, (l) => l[coluna] !== valor], ordem),
      in: (coluna: string, valores: unknown[]) =>
        consulta(tabela, [...predicados, (l) => valores.includes(l[coluna])], ordem),
      limit: (n: number) => {
        // Teto aplicado de verdade, como o PostgREST: sem ele, um dublê
        // sem limite faria qualquer paginação parecer correta.
        let vistos = 0;
        return consulta(tabela, [...predicados, () => vistos++ < n], ordem);
      },
      gte: () => consulta(tabela, predicados, ordem),
      // `order` é o que faz o caso "maior prioridade" medir a ROTA e não o
      // dublê: sem ele, o vencedor seria o primeiro do fixture, e a ordem que a
      // rota pede ao banco não estaria sendo exercida.
      order: (coluna: string, opts?: { ascending?: boolean }) =>
        consulta(tabela, predicados, (a, b) => {
          const direcao = opts?.ascending === false ? -1 : 1;
          return direcao * (Number(a[coluna] ?? 0) - Number(b[coluna] ?? 0));
        }),
      maybeSingle: async () => ({ data: linhas()[0] ?? null, error: null }),
      then: (resolve: (v: { data: Linha[]; error: null }) => unknown) =>
        resolve({ data: linhas(), error: null }),
    };
    return api;
  }
  return {
    from: (tabela: string) => consulta(tabela),
    // A resposta de cada função vem do fixture com o nome dela.
    rpc: async (nome: string) => ({ data: nome === "fn_admin_uso" ? (tabelas.fn_admin_uso?.[0] ?? null) : (tabelas[nome] ?? []), error: null }),
  };
}

function org(id: string, nome: string): Linha {
  return { id, display_name: nome, slug: id.slice(0, 6) };
}

function agentePublicado(over: Linha = {}): Linha {
  return {
    organization_id: ORG_A,
    name: "Agente A",
    priority: 0,
    published_version_id: "88888888-8888-4888-8888-888888888888",
    archived_at: null,
    ...over,
  };
}

beforeEach(() => {
  vi.mocked(requirePlatformAdmin).mockReset();
  vi.mocked(requirePlatformAdmin).mockResolvedValue({ user: { id: USER } } as never);
  vi.mocked(audit).mockClear();
  vi.mocked(createAdminClient).mockReset();
  vi.mocked(createAdminClient).mockReturnValue(
    dubleAdmin({ organizations: [org(ORG_A, "Cliente A"), org(ORG_B, "Cliente B")] }) as never,
  );
});

function chamar() {
  return GET(new NextRequest("http://localhost/api/v1/admin/usage?range=30d"));
}

describe("GET /api/v1/admin/usage — os números vêm somados do banco", () => {
  it("a linha da organização e a série do dia saem de fn_admin_uso, acima do teto de linhas da REST", async () => {
    const hoje = new Date().toISOString().slice(0, 10);
    const soma = { mensagens: 4321, conversas: 1500, invocacoes: 2000, tokens: 9000, custo_cents: 77 };
    vi.mocked(createAdminClient).mockReturnValue(
      dubleAdmin({
        organizations: [org(ORG_A, "Cliente A"), org(ORG_B, "Cliente B")],
        fn_admin_uso: [{ organizacoes: { [ORG_A]: soma }, dias: { [hoje]: soma } }],
      }) as never,
    );

    const { data } = await (await chamar()).json();

    expect(data.tenants[0]).toMatchObject({
      organization_id: ORG_A,
      messages_count: 4321,
      conversations_count: 1500,
      ai_invocations_count: 2000,
      ai_tokens_total: 9000,
      ai_cost_cents: 77,
    });
    expect(data.tenants[1]).toMatchObject({ messages_count: 0, ai_cost_cents: 0 });
    expect(data.series.messages.at(-1)).toEqual({ date: hoje, count: 4321 });
  });
});

describe("GET /api/v1/admin/usage — agente na carteira", () => {
  it("recusa quem não é platform admin", async () => {
    vi.mocked(requirePlatformAdmin).mockRejectedValue(new Error("nope"));

    const res = await chamar();

    expect(res.status).toBe(403);
    expect(vi.mocked(createAdminClient)).not.toHaveBeenCalled();
  });

  it("traz o nome do agente publicado de cada organização", async () => {
    vi.mocked(createAdminClient).mockReturnValue(
      dubleAdmin({
        organizations: [org(ORG_A, "Cliente A"), org(ORG_B, "Cliente B")],
        ai_agents: [
          agentePublicado(),
          agentePublicado({ organization_id: ORG_B, name: "Agente B" }),
        ],
      }) as never,
    );

    const corpo = await (await chamar()).json();
    const porOrg = Object.fromEntries(
      corpo.data.tenants.map((t: { organization_id: string; agent_name: string | null }) => [
        t.organization_id,
        t.agent_name,
      ]),
    );

    expect(porOrg[ORG_A]).toBe("Agente A");
    expect(porOrg[ORG_B]).toBe("Agente B");
  });

  it("agente sem publicada não conta como atendendo", async () => {
    vi.mocked(createAdminClient).mockReturnValue(
      dubleAdmin({
        organizations: [org(ORG_A, "Cliente A")],
        ai_agents: [agentePublicado({ published_version_id: null })],
      }) as never,
    );

    const corpo = await (await chamar()).json();

    expect(corpo.data.tenants[0].agent_name).toBeNull();
  });

  it("agente arquivado não conta como atendendo", async () => {
    vi.mocked(createAdminClient).mockReturnValue(
      dubleAdmin({
        organizations: [org(ORG_A, "Cliente A")],
        ai_agents: [agentePublicado({ archived_at: "2026-08-01T00:00:00.000Z" })],
      }) as never,
    );

    const corpo = await (await chamar()).json();

    expect(corpo.data.tenants[0].agent_name).toBeNull();
  });

  it("com dois publicados, vence o de maior prioridade", async () => {
    vi.mocked(createAdminClient).mockReturnValue(
      dubleAdmin({
        organizations: [org(ORG_A, "Cliente A")],
        ai_agents: [
          agentePublicado({ name: "Prioridade baixa", priority: 0 }),
          agentePublicado({ name: "Prioridade alta", priority: 10 }),
        ],
      }) as never,
    );

    const corpo = await (await chamar()).json();

    expect(corpo.data.tenants[0].agent_name).toBe("Prioridade alta");
  });

  it("agente de outra organização não aparece na linha desta", async () => {
    vi.mocked(createAdminClient).mockReturnValue(
      dubleAdmin({
        organizations: [org(ORG_A, "Cliente A")],
        ai_agents: [agentePublicado({ organization_id: ORG_B, name: "Do vizinho" })],
      }) as never,
    );

    const corpo = await (await chamar()).json();

    expect(corpo.data.tenants).toHaveLength(1);
    expect(corpo.data.tenants[0].agent_name).toBeNull();
  });
});
