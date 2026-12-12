/**
 * O caminho que RECUSA por falta de Otis Coins: `aplicarOrcamento` com banco
 * falso, e a escolta do turno, que não pode passar a conversa nesse caso.
 * A decisão pura está em `lib/otis/gate.test.ts`.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import { comHandoffSeOrcamentoAcabar } from "@/lib/agent-engine/agent/inbound-turn";
import {
  aplicarOrcamento,
  OtisSaldoInsuficienteError,
  type EntradaDoGate,
} from "@/lib/agent-engine/edge/llm/run-model-call";

afterEach(() => vi.unstubAllEnvs());

/** Saldo 4 para uma operação de 5; `falha` faz a leitura do saldo estourar. */
function gate(chave: string, falha = false) {
  vi.stubEnv("OTIS_COINS_ENFORCEMENT", chave);
  const query = vi.fn(async (sql: string, _params?: unknown[]) => {
    if (sql.includes("from otis_saldos")) {
      if (falha) throw new Error("banco fora");
      return { rows: [{ saldo: 4, ja_cobrada: false }] };
    }
    return { rows: [] };
  });
  const entrada = {
    db: { query },
    organizationId: "org1",
    orcamentoDaConfig: { modo: "off" },
    orcamentoIndisponivelPorque: null,
    chave: "on",
    origemDaChave: "credencial_da_organizacao",
    purpose: "agent_turn",
    provider: "openai",
    model: "m",
    origem: "padrao",
    input: { tenantId: "org1" },
  } as unknown as EntradaDoGate;
  return { query, chamar: () => aplicarOrcamento(entrada) };
}

describe("recusa por falta de Otis Coins", () => {
  it("em bloquear: lança, grava a linha de falha e marca zerado_em", async () => {
    const { query, chamar } = gate("bloquear");
    await expect(chamar()).rejects.toBeInstanceOf(OtisSaldoInsuficienteError);
    const sqls = query.mock.calls.map(([sql]) => sql);
    expect(sqls.some((s) => s.includes("insert into llm_calls"))).toBe(true);
    expect(sqls.some((s) => s.includes("update otis_saldos set zerado_em"))).toBe(true);
  });

  it("em avisar: segue sem gravar nada", async () => {
    const { query, chamar } = gate("avisar");
    await expect(chamar()).resolves.toBeUndefined();
    expect(query).toHaveBeenCalledTimes(1);
  });

  it("leitura do saldo falhou: segue", async () => {
    await expect(gate("bloquear", true).chamar()).resolves.toBeUndefined();
  });

  it.each([
    ["bloquear", [["select fn_otis_silenciar($1, $2) as silenciou", ["org1", "c1"]]]],
    ["avisar", []],
  ])("turno recusado em %s: repropaga sem avisar o cliente nem travar o contato", async (chave, consultas) => {
    vi.stubEnv("OTIS_COINS_ENFORCEMENT", chave);
    const erro = new OtisSaldoInsuficienteError();
    const query = vi.fn(async () => ({ rows: [{ silenciou: true }] }));
    const briefingDoCheckpoint = vi.fn();
    const avisarLead = vi.fn();
    await expect(
      comHandoffSeOrcamentoAcabar(
        { pool: { query } as never, tenantId: "org1", leadId: "l1", conversationId: "c1", briefingDoCheckpoint, avisarLead, log: {} as never },
        async () => {
          throw erro;
        },
      ),
    ).rejects.toBe(erro);
    expect(briefingDoCheckpoint).not.toHaveBeenCalled();
    expect(avisarLead).not.toHaveBeenCalled();
    expect(query.mock.calls).toEqual(consultas);
  });
});
