import { describe, expect, it } from "vitest";

import { LEAD_STAGES } from "@/lib/agent-engine/agent/lead-state";
import {
  comSlugs,
  configDoFunilSchema,
  normalizarPipeline,
  pipelineIgual,
  recusaDoBanco,
  type ConfigDoFunil,
} from "./config-do-funil";

const U1 = "11111111-1111-4111-8111-111111111111";
const U2 = "22222222-2222-4222-8222-222222222222";

const etapa = (over: Record<string, unknown> = {}) => ({
  id: U1,
  name: "Novo",
  color: "#2563eb",
  win_probability: 10,
  expected_duration_hours: null,
  avisar_na_central: false,
  is_won: false,
  is_lost: false,
  archived: false,
  ...over,
});
const regras = () =>
  LEAD_STAGES.map((momento) => ({ momento, acao: "none", dest_pipeline_id: null, dest_stage_id: null }));
const pedido = (over: Record<string, unknown> = {}) => ({
  expected_revision: "abc",
  stages: [etapa()],
  pipeline: {
    vocabulary_won: "Ganho",
    vocabulary_lost: "Perdido",
    won_reasons: [],
    lost_reasons: [],
    won_reason_required: false,
    lost_reason_required: true,
  },
  rules: regras(),
  ...over,
});

describe("configDoFunilSchema", () => {
  it("aceita o pedido mínimo e preenche deletes/moves", () => {
    const r = configDoFunilSchema.parse(pedido());
    expect(r.deletes).toEqual([]);
    expect(r.moves).toEqual([]);
  });

  it("exige as sete regras — uma por momento do atendimento", () => {
    expect(configDoFunilSchema.safeParse(pedido({ rules: regras().slice(1) })).success).toBe(false);
  });

  it("regra que move/copia precisa de funil e etapa de destino", () => {
    const rules: Array<Record<string, unknown>> = regras();
    rules[1] = { momento: rules[1]!.momento, acao: "move", dest_pipeline_id: U2, dest_stage_id: null };
    expect(configDoFunilSchema.safeParse(pedido({ rules })).success).toBe(false);
  });

  it("etapa nova precisa de temp_id", () => {
    expect(configDoFunilSchema.safeParse(pedido({ stages: [etapa({ id: null })] })).success).toBe(false);
    expect(configDoFunilSchema.safeParse(pedido({ stages: [etapa({ id: null, temp_id: "novo-1" })] })).success).toBe(true);
  });

  it("recusa chance fora de 0–100, janela fora de 1–8760 h e cor fora da paleta", () => {
    for (const ruim of [{ win_probability: 101 }, { expected_duration_hours: 0 }, { expected_duration_hours: 8761 }, { color: "azul" }]) {
      expect(configDoFunilSchema.safeParse(pedido({ stages: [etapa(ruim)] })).success).toBe(false);
    }
  });

  it("recusa campo desconhecido (strict) — o corpo não carrega organization_id", () => {
    expect(configDoFunilSchema.safeParse(pedido({ organization_id: U1 })).success).toBe(false);
  });

  it("motivo de perda aceita texto ou {label, categoria}", () => {
    const p = pedido();
    (p.pipeline as { lost_reasons: unknown[] }).lost_reasons = ["Preço", { label: "Concorrente", categoria: "price" }];
    expect(configDoFunilSchema.safeParse(p).success).toBe(true);
  });
});

describe("comSlugs — slug só para etapa nova, único entre todas", () => {
  it("não repete slug existente nem de outra etapa nova", () => {
    const cfg = configDoFunilSchema.parse(
      pedido({ stages: [etapa(), etapa({ id: null, temp_id: "n1", name: "Proposta" }), etapa({ id: null, temp_id: "n2", name: "Proposta" })] }),
    ) as ConfigDoFunil;
    const r = comSlugs(cfg, ["proposta"]) as { stages: Array<{ slug?: string }> };
    expect(r.stages[0]!.slug).toBeUndefined();
    const novos = [r.stages[1]!.slug, r.stages[2]!.slug];
    expect(new Set(["proposta", ...novos]).size).toBe(3);
  });
});

describe("recusaDoBanco", () => {
  it("traduz PT404/PT409/PT422 com o hint como código", () => {
    expect(recusaDoBanco({ code: "PT409", message: "mudou", hint: "revisao_antiga" })).toEqual({
      status: 409,
      codigo: "revisao_antiga",
      mensagem: "mudou",
    });
    expect(recusaDoBanco({ code: "PT422", message: "x" })?.status).toBe(422);
    expect(recusaDoBanco({ code: "PT404", message: "x" })?.status).toBe(404);
  });
  it("motivo de perda exigido pelo funil de destino vira 422 explicável", () => {
    expect(recusaDoBanco({ code: "22023", message: "lost_reason_required" })?.codigo).toBe("lost_reason_required");
  });
  it("erro desconhecido não é mascarado", () => {
    expect(recusaDoBanco({ code: "XX000", message: "boom" })).toBeNull();
    expect(recusaDoBanco(null)).toBeNull();
  });
});

describe("normalizarPipeline / pipelineIgual", () => {
  it("padrão: perda exige motivo (comportamento histórico) e ganho não", () => {
    const n = normalizarPipeline({ vocabulary: null, settings: null });
    expect(n.lost_reason_required).toBe(true);
    expect(n.won_reason_required).toBe(false);
    expect(n.vocabulary_won).toBe("Ganho");
  });
  it("só `false` explícito desliga a exigência de perda", () => {
    expect(normalizarPipeline({ vocabulary: {}, settings: { lost_reason_required: false } }).lost_reason_required).toBe(false);
  });
  it("lê motivo como texto ou como objeto, e compara o pedido com o gravado", () => {
    const n = normalizarPipeline({
      vocabulary: { won: "Pago", lost: "Cancelado" },
      settings: { lost_reasons: ["Preço", { label: "Sumiu", categoria: "no_response" }], won_reasons: ["Indicação"] },
    });
    expect(n.lost_reasons).toEqual([
      { label: "Preço", categoria: null },
      { label: "Sumiu", categoria: "no_response" },
    ]);
    const igual = {
      vocabulary_won: "Pago",
      vocabulary_lost: "Cancelado",
      won_reasons: ["Indicação"],
      lost_reasons: ["Preço", { label: "Sumiu", categoria: "no_response" }],
      won_reason_required: false,
      lost_reason_required: true,
    };
    expect(pipelineIgual(igual, n)).toBe(true);
    expect(pipelineIgual({ ...igual, vocabulary_won: "Ganho" }, n)).toBe(false);
  });
});
