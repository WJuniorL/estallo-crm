import { describe, expect, it } from "vitest";
import {
  advanceRun,
  agregarStatus,
  temEspera,
  type ActionDef,
  type ExecDeps,
  type RunPatch,
  type RunRow,
  type RunStore,
} from "@/lib/automation/run-executor";
import type { ActionExecutor, ActionResultDetail } from "@/lib/automation/types";
import type { EventRow } from "@/lib/event-log/dispatcher";

const T0 = new Date("2026-12-15T12:00:00.000Z");

function montar(actions: ActionDef[], opts: { status?: RunRow["status"]; cursor?: number; state?: Record<string, unknown> } = {}) {
  const run: RunRow = {
    id: "run-1",
    organization_id: "org-1",
    rule_id: "rule-1",
    status: opts.status ?? "running",
    cursor: opts.cursor ?? 0,
    state: opts.state ?? {},
    actions_snapshot: actions,
    actions_result: [],
    event_snapshot: { id: "ev-1", organization_id: "org-1", event_type: "lead.created", payload: {} } as unknown as EventRow,
  };
  const saves: Partial<RunPatch>[] = [];
  const steps = new Map<number, string>();
  const store: RunStore = {
    async save(_id, patch) {
      saves.push(patch);
    },
    async reserveStep(_run, pos) {
      const existente = steps.get(pos);
      if (existente) return { reservado: false, existente: existente as "started" };
      steps.set(pos, "started");
      return { reservado: true };
    },
    async finishStep(_id, pos, r: ActionResultDetail) {
      steps.set(pos, r.status);
    },
  };
  const chamadas: string[] = [];
  const acoes: Record<string, ActionExecutor> = {
    send: {
      type: "send",
      async execute() {
        chamadas.push("send");
        return { type: "send", status: "success" };
      },
    },
    boom: {
      type: "boom",
      async execute() {
        chamadas.push("boom");
        throw new Error("rede caiu");
      },
    },
  };
  const deps: ExecDeps = {
    store,
    getAction: (t) => acoes[t],
    context: { lead: { title: "Bia" } },
    ctxBase: {
      admin: {} as never,
      organizationId: "org-1",
      ruleId: "rule-1",
      ruleName: "R",
      event: run.event_snapshot,
      requestId: "ev-1",
    },
    fuso: "America/Sao_Paulo",
    now: () => T0,
  };
  return { run, deps, saves, steps, chamadas, acoes };
}

describe("advanceRun", () => {
  it("regra sem espera: executa tudo e fecha como success", async () => {
    const { run, deps, saves } = montar([{ type: "send" }, { type: "send" }]);
    expect(await advanceRun(run, deps)).toBe("success");
    expect(saves.at(-1)).toMatchObject({ status: "success", cursor: 2, holds_contact: false });
  });

  it("wait: grava o relógio e PARA — o passo seguinte não roda", async () => {
    const { run, deps, saves, chamadas } = montar([{ type: "send" }, { type: "wait", config: { minutes: 30 } }, { type: "send" }]);
    expect(await advanceRun(run, deps)).toBe("waiting");
    expect(chamadas).toEqual(["send"]);
    expect(saves.at(-1)).toMatchObject({ status: "waiting", cursor: 2, next_eval_at: "2026-12-15T12:30:00.000Z" });
  });

  it("retomada: continua do cursor, sem repetir o que já saiu", async () => {
    const { run, deps, chamadas } = montar([{ type: "send" }, { type: "wait", config: { minutes: 30 } }, { type: "send" }], {
      status: "waiting",
      cursor: 2,
    });
    expect(await advanceRun(run, deps)).toBe("success");
    expect(chamadas).toEqual(["send"]);
  });

  it("wait_for_reply: espera; no relógio (prazo estourado) segue com resposta_recebida=false", async () => {
    const a = montar([{ type: "wait_for_reply", config: { timeout_minutes: 60 } }, { type: "send" }]);
    expect(await advanceRun(a.run, a.deps)).toBe("waiting_reply");
    expect(a.saves.at(-1)).toMatchObject({ cursor: 1, next_eval_at: "2026-12-15T13:00:00.000Z" });

    const b = montar(
      [
        { type: "wait_for_reply", config: { timeout_minutes: 60 } },
        { type: "send", only_if: { conditions: [{ field: "state.resposta_recebida", op: "eq", value: "true" }] } },
      ],
      { status: "waiting_reply", cursor: 1 },
    );
    expect(await advanceRun(b.run, b.deps)).toBe("success");
    expect(b.chamadas).toEqual([]); // sem resposta, o "Só se" dispensa o envio
  });

  it("resposta recebida: o 'Só se' sobre o estado deixa o passo rodar", async () => {
    const { run, deps, chamadas } = montar(
      [{ type: "send", only_if: { conditions: [{ field: "state.resposta_recebida", op: "eq", value: "true" }] } }],
      { status: "waiting", state: { resposta_recebida: "true" } },
    );
    expect(await advanceRun(run, deps)).toBe("success");
    expect(chamadas).toEqual(["send"]);
  });

  it("'Só se' falso dispensa a ação e NÃO conta como falha", async () => {
    const { run, deps, saves } = montar([
      { type: "send", only_if: { conditions: [{ field: "lead.title", op: "eq", value: "Outro" }] } },
    ]);
    expect(await advanceRun(run, deps)).toBe("success");
    expect(saves.at(-1)?.actions_result?.[0]).toMatchObject({ status: "skipped", detail: { reason: "so_se_falso" } });
  });

  it("'Só se' com OU", async () => {
    const { run, deps, chamadas } = montar([
      {
        type: "send",
        only_if: {
          logic: "or",
          conditions: [
            { field: "lead.title", op: "eq", value: "Outro" },
            { field: "lead.title", op: "eq", value: "Bia" },
          ],
        },
      },
    ]);
    await advanceRun(run, deps);
    expect(chamadas).toEqual(["send"]);
  });

  it("passo reservado e nunca fechado (queda no envio) vira falha e NÃO reenvia", async () => {
    const { run, deps, steps, chamadas, saves } = montar([{ type: "send" }]);
    steps.set(0, "started");
    expect(await advanceRun(run, deps)).toBe("failed");
    expect(chamadas).toEqual([]);
    expect(saves.at(-1)?.actions_result?.[0]).toMatchObject({ status: "failed", error: "interrompido_no_meio_do_passo" });
  });

  it("falha continua por padrão; on_error=stop interrompe", async () => {
    const a = montar([{ type: "boom" }, { type: "send" }]);
    expect(await advanceRun(a.run, a.deps)).toBe("partial");
    expect(a.chamadas).toEqual(["boom", "send"]);

    const b = montar([{ type: "boom", on_error: "stop" }, { type: "send" }]);
    expect(await advanceRun(b.run, b.deps)).toBe("failed");
    expect(b.chamadas).toEqual(["boom"]);
  });

  it("janela de envio fechada adia o passo sem reservá-lo nem avançar o cursor", async () => {
    const { run, deps, acoes, steps, saves } = montar([{ type: "send" }]);
    acoes.send!.postponeUntil = async () => "2026-12-15T15:00:00.000Z";
    expect(await advanceRun(run, deps)).toBe("waiting");
    expect(steps.size).toBe(0);
    expect(saves.at(-1)).toMatchObject({ cursor: 0, next_eval_at: "2026-12-15T15:00:00.000Z" });
  });

  it("finish fecha com o desfecho e não roda o que vem depois", async () => {
    const { run, deps, saves, chamadas } = montar([{ type: "finish", config: { outcome: "converted" } }, { type: "send" }]);
    expect(await advanceRun(run, deps)).toBe("success");
    expect(chamadas).toEqual([]);
    expect(saves.at(-1)).toMatchObject({ outcome: "converted" });
  });

  it("ação vetada (laço) é pulada, não executada", async () => {
    const { run, deps, chamadas } = montar([{ type: "send" }]);
    deps.vetada = () => "acao_fecharia_laco";
    expect(await advanceRun(run, deps)).toBe("failed");
    expect(chamadas).toEqual([]);
  });
});

describe("agregarStatus / temEspera", () => {
  it("segue o agregado do motor sem espera", () => {
    expect(agregarStatus([{ type: "a", status: "success" }])).toBe("success");
    expect(agregarStatus([{ type: "a", status: "success" }, { type: "b", status: "failed" }])).toBe("partial");
    expect(agregarStatus([{ type: "a", status: "skipped" }])).toBe("failed");
    expect(agregarStatus([{ type: "a", status: "postponed" }])).toBe("adiado");
  });
  it("temEspera", () => {
    expect(temEspera([{ type: "send" }])).toBe(false);
    expect(temEspera([{ type: "send" }, { type: "wait" }])).toBe(true);
  });
});
