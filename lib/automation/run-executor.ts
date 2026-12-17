/**
 * Executor DURÁVEL das regras: anda uma execução (`automation_rule_runs`) ação
 * por ação, e PARA onde a regra manda esperar (`wait`, `wait_for_reply`) ou
 * quando o envio precisa aguardar a janela. Quem o retoma é o cron
 * `automation-worker` (via `fn_claim_due_automation_runs`), a resposta do cliente
 * (`acordarEsperasPorResposta`) ou o próprio motor, no primeiro passo.
 *
 * Garantias — cada uma tem teste em `run-executor.test.ts`:
 * - o run existe ANTES de qualquer efeito, e o cursor é gravado a cada ação;
 * - o passo é RESERVADO antes do efeito (`automation_run_steps`, único por
 *   `(run, posição)`): se o processo cair no meio do envio, o passo reservado e
 *   nunca finalizado vira falha "interrompido" e NÃO é refeito — envio em dobro é
 *   pior que não-envio;
 * - as ações vêm da cópia do momento do disparo (`actions_snapshot`): editar a
 *   regra não altera quem está no meio.
 *
 * Os efeitos são os MESMOS executores do registry (`lib/automation/actions/`),
 * com as mesmas guardas de envio.
 */
import { evaluateConditions, type ConditionLogic, type RuleCondition } from "@/lib/automation/conditions";
import type { ActionCtx, ActionExecutor, ActionResultDetail } from "@/lib/automation/types";
import type { EventRow } from "@/lib/event-log/dispatcher";
import { alvoDaEsperaAte } from "@/lib/automation/espera-ate";

export interface ActionDef {
  type: string;
  config?: Record<string, unknown>;
  only_if?: { conditions: RuleCondition[]; logic?: ConditionLogic };
  /** Padrão `continue` — o comportamento de sempre do motor: uma falha não derruba as demais. */
  on_error?: "stop" | "continue";
}

export type RunStatus =
  | "running"
  | "waiting"
  | "waiting_reply"
  | "paused"
  | "cancelled"
  | "success"
  | "partial"
  | "failed"
  | "adiado";

export interface RunRow {
  id: string;
  organization_id: string;
  rule_id: string;
  status: RunStatus;
  cursor: number;
  state: Record<string, unknown>;
  actions_snapshot: ActionDef[];
  actions_result: ActionResultDetail[];
  event_snapshot: EventRow;
}

export interface RunPatch {
  status: RunStatus;
  cursor: number;
  state: Record<string, unknown>;
  actions_result: ActionResultDetail[];
  next_eval_at: string | null;
  /** `null` solta o lease; ausente o mantém (o checkpoint de uma passada em curso). */
  claimed_until: null;
  holds_contact?: boolean;
  outcome?: string | null;
  completed_at?: string | null;
}

/** A porta do banco: o executor não sabe de Supabase, e por isso é testável sem Postgres. */
export interface RunStore {
  save(runId: string, patch: Partial<RunPatch>): Promise<void>;
  /** `true` = reservou agora; `false` = já existia (devolve o estado em `existente`). */
  reserveStep(
    run: Pick<RunRow, "id" | "organization_id">,
    position: number,
    actionType: string,
  ): Promise<{ reservado: true } | { reservado: false; existente: "started" | "success" | "failed" | "skipped" | "postponed" | "waiting" }>;
  finishStep(runId: string, position: number, result: ActionResultDetail): Promise<void>;
}

export interface ExecDeps {
  store: RunStore;
  getAction(type: string): ActionExecutor | undefined;
  /** Contexto hidratado (lead/contact/...) — o `state` da execução entra nele como `state.*`. */
  context: Record<string, unknown>;
  ctxBase: Omit<ActionCtx, "actionIndex" | "ruleActions" | "context">;
  /** Veto de laço do #1528: um motivo = a ação não roda. */
  vetada?(action: ActionDef): string | null;
  /** Fuso da organização, para `wait.until_time`. */
  fuso: string;
  now(): Date;
}

/** Entradas de `actions_result` que não contam como "não enviada": o "Só se" que deu falso. */
const ehSoSeFalso = (r: ActionResultDetail) => r.status === "skipped" && r.detail?.reason === "so_se_falso";

/**
 * O agregado da execução — a MESMA regra do motor sem espera, para a tela dizer
 * o mesmo nos dois caminhos (ver o comentário do agregador em `engine.ts`).
 * Uma ação que o "Só se" dispensou não é falha: não entra na conta.
 */
export function agregarStatus(results: ActionResultDetail[]): "success" | "partial" | "failed" | "adiado" {
  const contadas = results.filter((r) => !ehSoSeFalso(r));
  const naoEnviadas = contadas.filter((r) => r.status === "failed" || r.status === "skipped").length;
  if (naoEnviadas > 0) return naoEnviadas === contadas.length ? "failed" : "partial";
  return contadas.some((r) => r.status === "postponed") ? "adiado" : "success";
}

export function temEspera(actions: ReadonlyArray<{ type: string }>): boolean {
  return actions.some((a) => a.type === "wait" || a.type === "wait_for_reply");
}

const MIN = 60_000;

export async function advanceRun(run: RunRow, deps: ExecDeps): Promise<RunStatus> {
  const { store, now } = deps;
  const actions = run.actions_snapshot;
  const results = [...run.actions_result];
  const state: Record<string, unknown> = { ...run.state };
  let cursor = run.cursor;

  // Quem chega com `waiting_reply` pelo relógio estourou o prazo da resposta; a
  // resposta de verdade passa por `acordarEsperasPorResposta`, que já virou `waiting`.
  if (run.status === "waiting_reply") state.resposta_recebida = "false";

  const base = (): Omit<RunPatch, "status"> => ({
    cursor,
    state,
    actions_result: results,
    next_eval_at: null,
    claimed_until: null,
  });
  const terminar = async (status: RunStatus, extra: Partial<RunPatch> = {}): Promise<RunStatus> => {
    await store.save(run.id, {
      ...base(),
      status,
      holds_contact: false,
      completed_at: now().toISOString(),
      ...extra,
    });
    return status;
  };
  const esperar = async (status: "waiting" | "waiting_reply", ate: Date): Promise<RunStatus> => {
    await store.save(run.id, { ...base(), status, next_eval_at: ate.toISOString() });
    return status;
  };

  while (cursor < actions.length) {
    const action = actions[cursor]!;
    const avaliavel = { ...deps.context, state };

    if (action.only_if && !evaluateConditions(action.only_if.conditions, avaliavel, action.only_if.logic ?? "and")) {
      results.push({ type: action.type, status: "skipped", detail: { reason: "so_se_falso", position: cursor } });
      cursor += 1;
      continue;
    }

    if (action.type === "wait") {
      const cfg = (action.config ?? {}) as { minutes?: number; until_time?: string };
      let ate: Date;
      if (typeof cfg.minutes === "number") {
        ate = new Date(now().getTime() + cfg.minutes * MIN);
      } else {
        const alvo = alvoDaEsperaAte({ hora: cfg.until_time ?? "" }, deps.fuso, now());
        if (!alvo.ok) {
          // Configuração torta não trava a execução para sempre: registra e segue.
          const { motivo: explicacao } = alvo;
          results.push({ type: "wait", status: "failed", error: explicacao });
          cursor += 1;
          continue;
        }
        ate = alvo.alvo;
      }
      cursor += 1;
      return esperar("waiting", ate);
    }

    if (action.type === "wait_for_reply") {
      const cfg = (action.config ?? {}) as { timeout_minutes?: number; save_to?: string };
      state.aguardando_resposta = { save_to: cfg.save_to ?? null };
      delete state.resposta_recebida;
      cursor += 1;
      return esperar("waiting_reply", new Date(now().getTime() + (cfg.timeout_minutes ?? 60) * MIN));
    }

    if (action.type === "finish") {
      cursor = actions.length;
      const outcome = (action.config as { outcome?: string } | undefined)?.outcome ?? "custom";
      return terminar(agregarStatus(results), { outcome });
    }

    const executor = deps.getAction(action.type);
    if (!executor) {
      results.push({ type: action.type, status: "failed", error: "unknown_action" });
      cursor += 1;
      continue;
    }
    const vetada = deps.vetada?.(action);
    if (vetada) {
      results.push({ type: action.type, status: "skipped", error: vetada });
      cursor += 1;
      continue;
    }

    const ctx: ActionCtx = {
      ...deps.ctxBase,
      context: avaliavel,
      actionIndex: cursor,
      ruleActions: actions,
    };

    // A janela de envio fechada adia ESTE passo — nada foi tentado, e o run espera.
    if (executor.postponeUntil) {
      const ate = await executor.postponeUntil(ctx, action.config ?? {});
      if (ate) {
        state.adiado_ate = ate;
        return esperar("waiting", new Date(ate));
      }
      delete state.adiado_ate;
    }

    const reserva = await store.reserveStep(run, cursor, action.type);
    let result: ActionResultDetail;
    if (!reserva.reservado) {
      if (reserva.existente === "started") {
        // O processo caiu depois de reservar e antes de fechar: o efeito pode
        // ter saído. Não repete.
        result = { type: action.type, status: "failed", error: "interrompido_no_meio_do_passo" };
        await store.finishStep(run.id, cursor, result);
        results.push(result);
      }
      // `success`/`failed`/...: o passo já tem desfecho — só anda.
      cursor += 1;
      continue;
    }
    try {
      result = await executor.execute(ctx, action.config ?? {});
    } catch (err) {
      result = { type: action.type, status: "failed", error: err instanceof Error ? err.message : String(err) };
    }
    await store.finishStep(run.id, cursor, result);
    results.push(result);
    cursor += 1;

    if (result.status === "failed" && action.on_error === "stop") {
      cursor = actions.length;
      return terminar(agregarStatus(results));
    }
    // Checkpoint: um crash daqui em diante retoma no passo seguinte.
    // Sem `status`/`next_eval_at`/`claimed_until`: o lease da passada segue valendo.
    await store.save(run.id, { cursor, state, actions_result: results });
  }

  return terminar(agregarStatus(results));
}
