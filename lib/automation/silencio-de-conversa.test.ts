import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

const origem = vi.hoisted(() => ({ at: 0 }));

vi.mock("@/lib/automation/silencio-db", () => ({
  createSupabaseSilenceSweepDb: () => ({
    loadSilentContactIds: async () => ["calado", "com-pessoa", "com-retorno", "ja-disparado", "ocupado"],
    loadContatosComPessoaNoComando: async () => new Set(["com-pessoa"]),
    loadContatosComRetornoVivo: async () => new Set(["com-retorno"]),
    origemDe: (_o: string, id: string) => ({ conversationId: `conv-${id}`, ultimaMensagemEm: origem.at }),
  }),
}));
vi.mock("@/lib/agenda/protecao-followup", () => ({ protecaoAgendaSupabase: async () => new Map() }));

import { configDaConversaParada } from "@/lib/automation/gatilhos-de-tempo";
import { varrerConversasParadas } from "@/lib/automation/silencio-de-conversa";

/** Cada tabela devolve as linhas dadas; os filtros não são simulados. */
function fakeAdmin(tabelas: Record<string, unknown[]>) {
  const emitidos: Array<Record<string, unknown>> = [];
  const admin = {
    from(tabela: string) {
      const q: Record<string, unknown> = {};
      for (const m of ["select", "eq", "in", "order"]) q[m] = () => q;
      q.then = (ok: (v: unknown) => unknown) => ok({ data: tabelas[tabela] ?? [], error: null });
      return q;
    },
    rpc: async (_nome: string, args: Record<string, unknown>) => {
      emitidos.push(args);
      return { error: null };
    },
  } as unknown as SupabaseClient;
  return { admin, emitidos };
}

const agora = new Date("2026-12-16T12:00:00Z");
origem.at = agora.getTime() - 2 * 24 * 3_600_000;

const regra = (actions: unknown[]) => ({
  id: "r1",
  organization_id: "o1",
  trigger_config: { minutos: 1440 },
  actions,
});

const tabelas = (actions: unknown[]) => ({
  automation_rules: [regra(actions)],
  event_log: [
    { entity_id: "ja-disparado", payload: { ancora: new Date(origem.at).toISOString() }, created_at: agora.toISOString() },
  ],
  automation_rule_runs: [{ contact_id: "ocupado" }],
  crm_leads: [{ id: "lead-1", contact_id: "calado" }],
});

describe("varredura da conversa parada", () => {
  it("dispara uma vez por episódio e pula pessoa no comando, retorno vivo e contato ocupado", async () => {
    const { admin, emitidos } = fakeAdmin(tabelas([{ type: "wait", config: {} }]));
    const resumo = await varrerConversasParadas(admin, agora);
    expect(resumo).toEqual({ regras: 1, emitidos: 1, falhas: 0 });
    expect(emitidos[0]!.p_entity_id).toBe("calado");
    expect(emitidos[0]!.p_payload).toMatchObject({ rule_id: "r1", lead_id: "lead-1", conversation_id: "conv-calado" });
  });

  it("regra sem espera não olha a ocupação do contato", async () => {
    const { admin, emitidos } = fakeAdmin(tabelas([{ type: "add_tag", config: {} }]));
    await varrerConversasParadas(admin, agora);
    expect(emitidos.map((e) => e.p_entity_id)).toEqual(["calado", "ocupado"]);
  });

  it("recusa configuração sem sentido", () => {
    expect(configDaConversaParada({ minutos: 4 })).toBeNull();
    expect(configDaConversaParada({ minutos: 60, maximo_minutos: 60 })).toBeNull();
    expect(configDaConversaParada({ minutos: 60 })).toMatchObject({ maximo_minutos: null, pausa_minutos: 0 });
  });
});
