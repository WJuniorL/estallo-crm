import { describe, expect, it } from "vitest";

import { converterFluxo } from "@/lib/automation/converter-followup";
import { flowGraphSchema } from "@/lib/followup/graph-schema";

const PIPE = "11111111-1111-4111-8111-111111111111";
const ETAPA_A = "22222222-2222-4222-8222-222222222222";
const ETAPA_B = "33333333-3333-4333-8333-333333333333";
const ambiente = {
  funilDaEtapa: new Map([[ETAPA_A, PIPE], [ETAPA_B, PIPE]]),
  channelSessionId: "44444444-4444-4444-8444-444444444444",
  agentId: "55555555-5555-4555-8555-555555555555",
};

type No = [id: string, type: string, config: Record<string, unknown>];
type Aresta = [de: string, para: string, condicao?: Record<string, unknown>];
const grafo = (nos: No[], arestas: Aresta[]) =>
  flowGraphSchema.parse({
    nodes: [["t", "trigger", {}] as No, ...nos].map(([id, type, config]) => ({ id, type, label: id, position: { x: 0, y: 0 }, config })),
    edges: arestas.map(([source, target, condition], i) => ({
      id: `e${i}`,
      source,
      target,
      condition: condition ?? { type: "always" },
    })),
  });

const produto = {
  branching: "per_check",
  combinator: "and",
  checks: [
    { id: "coleta", label: "Coleta", field: "product", op: "eq", value: "Curso de Coleta" },
    { id: "micro", label: "Micro", field: "product", op: "eq", value: "Curso de Micro" },
  ],
};

describe("conversão de fluxo em regra", () => {
  it("etapa + condição por produto: um 'Só se' por caminho, e o fim encerra o caminho", () => {
    const { regra, perdas } = converterFluxo(
      {
        name: "Pós-venda",
        handoff_policy: "allow",
        trigger_config: { kind: "stage_change", params: { stage_id: ETAPA_A } },
        graph: grafo(
          [
            ["oi", "action", { mode: "text", body: "Obrigado, {{nome}}!" }],
            ["espera", "wait", { mode: "fixed", duration_ms: 180_000 }],
            ["cond", "condition", produto],
            ["m1", "action", { mode: "text", body: "Coleta" }],
            ["f1", "end", { outcome: "converted" }],
            ["m2", "action", { mode: "text", body: "Micro" }],
            ["f2", "end", { outcome: "converted" }],
            ["outro", "end", { outcome: "custom" }],
          ],
          [
            ["t", "oi"],
            ["oi", "espera"],
            ["espera", "cond"],
            ["cond", "m1", { type: "branch", branch_id: "coleta" }],
            ["cond", "m2", { type: "branch", branch_id: "micro" }],
            ["cond", "outro"],
            ["m1", "f1"],
            ["m2", "f2"],
          ],
        ),
      },
      ambiente,
    );
    expect(perdas).toEqual([]);
    expect(regra.conditions).toEqual([{ field: "event.to_stage_id", op: "eq", value: ETAPA_A }]);
    expect(regra.actions.map((a) => [a.type, a.only_if?.conditions[0]?.value ?? null])).toEqual([
      ["send_whatsapp_message", null],
      ["wait", null],
      ["send_whatsapp_message", "Curso de Coleta"],
      ["finish", "Curso de Coleta"],
      ["send_whatsapp_message", "Curso de Micro"],
      ["finish", "Curso de Micro"],
    ]);
    expect(regra.settings).toEqual({ cancelar_ao_responder: false, cancelar_com_humano: false });
  });

  it("silêncio com condição de etapa no começo: a condição vira o SE da regra", () => {
    const { regra, perdas } = converterFluxo(
      {
        name: "Remarketing",
        handoff_policy: "cancel",
        trigger_config: {
          kind: "silence",
          cancel_on_reply: true,
          params: { threshold_minutes: 1440, max_silence_minutes: 2880, reentry_pause_minutes: 0 },
        },
        graph: grafo(
          [
            ["cond", "condition", { combinator: "or", checks: [ETAPA_A, ETAPA_B].map((value) => ({ field: "lead_stage", op: "eq", value })) }],
            ["mover", "move_lead", { stage_id: ETAPA_B, aplicar_em: "" }],
            ["ia", "action", { mode: "ai_message", prompt_hint: "Retome a conversa." }],
            ["espera", "wait", { mode: "fixed", duration_ms: 86_400_000 }],
            ["fim", "end", { outcome: "exhausted" }],
            ["fora", "end", { outcome: "custom" }],
          ],
          [
            ["t", "cond"],
            ["cond", "mover", { type: "cond_result", value: true }],
            ["cond", "fora", { type: "cond_result", value: false }],
            ["mover", "ia"],
            ["ia", "espera"],
            ["espera", "fim"],
          ],
        ),
      },
      ambiente,
    );
    expect(perdas).toEqual([]);
    expect(regra.trigger_event).toBe("conversation.silent_for");
    expect(regra.trigger_config).toMatchObject({ minutos: 1440, maximo_minutos: 2880 });
    expect(regra.condition_logic).toBe("or");
    expect(regra.conditions.map((c) => c.value)).toEqual([ETAPA_A, ETAPA_B]);
    expect(regra.actions.map((a) => a.type)).toEqual(["create_or_move_lead", "send_ai_message", "wait", "finish"]);
    expect(regra.actions.every((a) => !a.only_if)).toBe(true);
    expect(regra.settings).toEqual({ cancelar_ao_responder: true, cancelar_com_humano: true });
  });

  it("gatilho sem equivalente e número indefinido nascem como perda", () => {
    const { perdas } = converterFluxo(
      {
        name: "Webhook",
        handoff_policy: "cancel",
        trigger_config: { kind: "webhook" },
        graph: grafo([["m", "action", { mode: "text", body: "oi" }]], [["t", "m"]]),
      },
      { ...ambiente, channelSessionId: null },
    );
    expect(perdas.join(" ")).toMatch(/gatilho/);
    expect(perdas.join(" ")).toMatch(/número/);
  });
});
