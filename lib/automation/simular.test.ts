import { describe, expect, it } from "vitest";
import { simularRegra } from "@/lib/automation/simular";

const ctx = { lead: { title: "Bia", value_cents: 9000 }, contact: { name: "Bia" } };

describe("simularRegra", () => {
  it("condição da regra falsa: nem começa", () => {
    expect(
      simularRegra({ conditions: [{ field: "lead.title", op: "eq", value: "Outro" }], actions: [{ type: "add_tag" }], context: ctx }),
    ).toEqual({ casa: false, passos: [] });
  });
  it("lista os passos na ordem, com a espera e o 'Só se' que depende da resposta", () => {
    const r = simularRegra({
      conditions: [],
      context: ctx,
      actions: [
        { type: "send_whatsapp_message" },
        { type: "wait_for_reply", config: { timeout_minutes: 60 } },
        { type: "create_task", only_if: { conditions: [{ field: "state.resposta_recebida", op: "eq", value: "false" }] } },
      ],
    });
    expect(r.casa).toBe(true);
    expect(r.passos.map((p) => p.resultado)).toEqual(["rodaria", "espera", "depende"]);
    expect(r.passos[1]!.espera).toEqual({ minutos: 60, ate_as: undefined, resposta: true });
  });
  it("'Só se' que já se resolve com os dados do caso", () => {
    const r = simularRegra({
      conditions: [],
      context: ctx,
      actions: [
        { type: "add_tag", only_if: { conditions: [{ field: "lead.value_cents", op: "gte", value: "5000" }] } },
        { type: "add_tag", only_if: { conditions: [{ field: "lead.value_cents", op: "gte", value: "50000" }] } },
      ],
    });
    expect(r.passos.map((p) => p.resultado)).toEqual(["rodaria", "dispensada"]);
  });
  it("finish encerra: o que vem depois não aparece", () => {
    const r = simularRegra({ conditions: [], context: ctx, actions: [{ type: "finish" }, { type: "add_tag" }] });
    expect(r.passos.map((p) => p.resultado)).toEqual(["fim"]);
  });
  it("wait por hora do dia", () => {
    const r = simularRegra({ conditions: [], context: ctx, actions: [{ type: "wait", config: { until_time: "09:00" } }] });
    expect(r.passos[0]).toMatchObject({ resultado: "espera", espera: { ate_as: "09:00" } });
  });
});
