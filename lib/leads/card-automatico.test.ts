import { describe, expect, it } from "vitest";

import { conversaCriaCardSozinha, lerCardAutomatico, salvarCardAutomatico } from "./card-automatico";
import { garantirLeadDaConversa } from "./nascimento-do-lead";

/** Banco de mentira: uma linha por tabela, e o registro do que foi filtrado, gravado e chamado. */
function banco(linhas: Record<string, unknown>) {
  const feito = { filtros: [] as string[], gravado: null as unknown, rpcs: [] as string[] };
  const from = (tabela: string) => {
    const q: Record<string, unknown> = {};
    for (const m of ["select", "is", "in", "order", "limit", "neq"]) q[m] = () => q;
    q.eq = (coluna: string, valor: unknown) => (feito.filtros.push(`${tabela}.${coluna}=${valor}`), q);
    q.update = (v: unknown) => ((feito.gravado = v), q);
    q.maybeSingle = async () => ({ data: linhas[tabela] ?? null, error: null });
    q.then = (ok: (v: unknown) => unknown) => ok({ data: null, error: null });
    return q;
  };
  const db = { from, rpc: async (nome: string) => (feito.rpcs.push(nome), { data: null, error: null }) };
  return { db: db as never, feito };
}

describe("card automático no primeiro contato", () => {
  it("só desliga com false explícito", () => {
    for (const v of [null, undefined, {}, [], { criar_card_no_primeiro_contato: "false" }])
      expect(lerCardAutomatico(v)).toBe(true);
    expect(lerCardAutomatico({ criar_card_no_primeiro_contato: false })).toBe(false);
  });

  it("decide pelo número da conversa, dentro da organização", async () => {
    const { db, feito } = banco({
      conversations: { channel_session_id: "canal" },
      channel_sessions: { metadata: { criar_card_no_primeiro_contato: false } },
    });
    expect(await conversaCriaCardSozinha(db, "org", "conv")).toBe(false);
    expect(feito.filtros).toContain("conversations.organization_id=org");
    expect(feito.filtros).toContain("channel_sessions.organization_id=org");
  });

  it("desligado: a conversa entra e nenhum card nasce", async () => {
    const { db, feito } = banco({
      contacts: { name: "Ana" },
      conversations: { channel_session_id: "canal" },
      channel_sessions: { metadata: { criar_card_no_primeiro_contato: false } },
    });
    const dados = { organizationId: "org", contactId: "c", conversationId: "conv", nomeDoContato: null };
    expect(await garantirLeadDaConversa(db, dados)).toEqual({ criado: false, motivo: "desligado_no_numero" });
    expect(feito.rpcs).toEqual([]);
  });

  it("ligado: segue para o funil de entrada", async () => {
    const { db } = banco({ contacts: { name: "Ana" }, conversations: { channel_session_id: "canal" }, channel_sessions: { metadata: {} } });
    const dados = { organizationId: "org", contactId: "c", conversationId: "conv", nomeDoContato: null };
    expect(await garantirLeadDaConversa(db, dados)).toMatchObject({ motivo: "sem_funil_de_entrada" });
  });

  it("gravar preserva as outras opções do número", async () => {
    const { db, feito } = banco({ channel_sessions: { metadata: { guardar_historico: true } } });
    expect(await salvarCardAutomatico(db, "org", "canal", false)).toBe(false);
    expect(feito.gravado).toEqual({ metadata: { guardar_historico: true, criar_card_no_primeiro_contato: false } });
    expect(await salvarCardAutomatico(banco({}).db, "org", "x", false)).toBeNull();
  });
});
