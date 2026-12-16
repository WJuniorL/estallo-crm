import { describe, expect, it, vi } from "vitest";

import { iniciarAutomacao, MAX_ENCADEAMENTO } from "./iniciar-automacao";

function banco(tabelas: Record<string, unknown[]>) {
  const rpc = vi.fn(async (_fn: string, _args: Record<string, unknown>) => ({ error: null }));
  const from = (nome: string) => {
    const resposta = { data: tabelas[nome] ?? [], error: null };
    const q: Record<string, unknown> = {
      maybeSingle: async () => ({ data: (tabelas[nome] ?? [])[0] ?? null, error: null }),
      then: (ok: (v: unknown) => unknown) => ok(resposta),
    };
    for (const m of ["select", "eq", "order", "limit"]) q[m] = () => q;
    return q;
  };
  return { admin: { from, rpc } as never, rpc };
}

const pedido = { organizationId: "org", ruleId: "regra", contactId: "contato", origem: "teste" };
const ligada = { is_active: true, actions: [{ type: "wait", config: { minutes: 10 } }] };

describe("iniciarAutomacao", () => {
  it("emite o evento apontado para a regra, com o negócio aberto do contato", async () => {
    const { admin, rpc } = banco({ automation_rules: [ligada], contacts: [{ id: "contato" }], crm_leads: [{ id: "lead" }] });
    await expect(iniciarAutomacao(admin, pedido)).resolves.toEqual({ ok: true });
    expect(rpc.mock.calls[0]?.[1]).toMatchObject({
      p_event_type: "automation.manual",
      p_organization_id: "org",
      p_payload: { rule_id: "regra", contact_id: "contato", lead_id: "lead" },
    });
  });

  it.each([
    ["automacao_nao_encontrada", {}],
    ["automacao_desligada", { automation_rules: [{ ...ligada, is_active: false }] }],
    ["contato_nao_encontrado", { automation_rules: [ligada] }],
    ["ja_em_andamento", { automation_rules: [ligada], contacts: [{ id: "contato" }], automation_rule_runs: [{ id: "run" }] }],
  ])("recusa com %s sem emitir nada", async (motivo, tabelas) => {
    const { admin, rpc } = banco(tabelas as Record<string, unknown[]>);
    await expect(iniciarAutomacao(admin, pedido)).resolves.toEqual({ ok: false, motivo });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("corta a corrente de automações que se iniciam em laço", async () => {
    const { admin, rpc } = banco({ automation_rules: [ligada], contacts: [{ id: "contato" }] });
    await expect(iniciarAutomacao(admin, { ...pedido, profundidade: MAX_ENCADEAMENTO + 1 })).resolves.toEqual({
      ok: false,
      motivo: "encadeamento_demais",
    });
    expect(rpc).not.toHaveBeenCalled();
  });
});
