/**
 * A porta do banco do executor durável (`run-executor.ts`): grava o run, os
 * passos, e é o único lugar que sabe como uma execução nasce, é retomada ou é
 * acordada pela resposta do cliente.
 *
 * Service role: toda consulta filtra `organization_id` — resolvido do EVENTO ou
 * da linha do run, nunca de body.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { EventRow } from "@/lib/event-log/dispatcher";
import type { ActionResultDetail } from "@/lib/automation/types";
import type { ActionDef, RunRow, RunStore } from "@/lib/automation/run-executor";
import { logger } from "@/lib/logger";
import { lerPolitica } from "@/lib/automation/politica";

/** Quanto tempo uma passada segura a execução antes de outro worker poder pegá-la. */
export const LEASE_SEGUNDOS = 300;

export function createRunStore(admin: SupabaseClient, organizationId: string): RunStore {
  return {
    async save(runId, patch) {
      const { error } = await admin
        .from("automation_rule_runs")
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq("id", runId)
        .eq("organization_id", organizationId);
      if (error) throw new Error(`run_save_failed: ${error.message}`);
    },
    async reserveStep(run, position, actionType) {
      const { error } = await admin.from("automation_run_steps").insert({
        organization_id: run.organization_id,
        run_id: run.id,
        position,
        lap: 0,
        action_type: actionType,
        status: "started",
      });
      if (!error) return { reservado: true };
      if (error.code !== "23505") throw new Error(`step_reserve_failed: ${error.message}`);
      const { data } = await admin
        .from("automation_run_steps")
        .select("status")
        .eq("run_id", run.id)
        .eq("organization_id", run.organization_id)
        .eq("position", position)
        .eq("lap", 0)
        .maybeSingle();
      return { reservado: false, existente: (data?.status ?? "started") as "started" };
    },
    async finishStep(runId, position, result: ActionResultDetail) {
      const { error } = await admin
        .from("automation_run_steps")
        .update({
          status: result.status,
          result: result.detail ?? {},
          error: result.error ?? null,
          finished_at: new Date().toISOString(),
        })
        .eq("run_id", runId)
        .eq("organization_id", organizationId)
        .eq("position", position)
        .eq("lap", 0);
      if (error) logger.error("[automation.run] não fechou o passo", { runId, position, error: error.message });
    },
  };
}

export interface NovoRun {
  event: EventRow;
  rule: { id: string; actions: ActionDef[]; settings?: unknown };
  contactId: string | null;
  leadId: string | null;
  conversationId: string | null;
}

/**
 * Cria o run ANTES de qualquer efeito, já com o lease da passada inline.
 *
 * O índice único de execução viva por contato (migration 0743) é a proteção
 * contra excesso de mensagens: se este contato já está nesta regra, grava um run
 * `cancelled` com o motivo — o bloqueio aparece no Histórico, não some — e
 * devolve `null`.
 */
export async function iniciarRun(admin: SupabaseClient, n: NovoRun): Promise<RunRow | null> {
  const agora = new Date();
  const base = {
    organization_id: n.event.organization_id,
    rule_id: n.rule.id,
    event_id: n.event.id,
    contact_id: n.contactId,
    lead_id: n.leadId,
    conversation_id: n.conversationId,
    event_snapshot: n.event,
    actions_snapshot: n.rule.actions,
    cursor: 0,
    state: { politica: lerPolitica(n.rule.settings) },
    actions_result: [],
    source: "event",
    mode: "production",
  };
  const { data, error } = await admin
    .from("automation_rule_runs")
    .insert({
      ...base,
      status: "running",
      next_eval_at: agora.toISOString(),
      claimed_until: new Date(agora.getTime() + LEASE_SEGUNDOS * 1000).toISOString(),
      holds_contact: n.contactId !== null,
    })
    .select("*")
    .maybeSingle();
  if (!error && data) return data as unknown as RunRow;
  if (error?.code === "23505") {
    await admin.from("automation_rule_runs").insert({
      ...base,
      status: "cancelled",
      cancel_reason: "ja_em_andamento",
      completed_at: agora.toISOString(),
      holds_contact: false,
    });
    return null;
  }
  throw new Error(`run_insert_failed: ${error?.message ?? "sem linha"}`);
}

/** Pega as execuções vencidas (rodízio por organização, `SKIP LOCKED`, só org ativa). */
export async function reclamarRunsVencidos(admin: SupabaseClient, limite = 25): Promise<RunRow[]> {
  const { data, error } = await admin.rpc("fn_claim_due_automation_runs", {
    p_limit: limite,
    p_lease_seconds: LEASE_SEGUNDOS,
  });
  if (error) throw new Error(`claim_failed: ${error.message}`);
  return (data ?? []) as unknown as RunRow[];
}

/** Encerra uma execução parada — só se ela ainda está no estado em que foi lida. */
export async function cancelarRun(
  admin: SupabaseClient,
  organizationId: string,
  runId: string,
  motivo: string,
  statusLido: string,
): Promise<void> {
  const agora = new Date().toISOString();
  const { error } = await admin
    .from("automation_rule_runs")
    .update({
      status: "cancelled",
      cancel_reason: motivo,
      completed_at: agora,
      next_eval_at: null,
      claimed_until: null,
      holds_contact: false,
      updated_at: agora,
    })
    .eq("id", runId)
    .eq("organization_id", organizationId)
    .eq("status", statusLido);
  if (error) logger.error("[automation.run] não cancelou a execução", { run_id: runId, error: error.message });
}

/**
 * O cliente respondeu: acorda as execuções que esperavam resposta DELE.
 *
 * Só toca em `waiting_reply` do mesmo contato e da mesma organização. O
 * motor chama isto ANTES de iniciar as regras do mesmo evento: a mensagem que
 * dispara uma regra não pode ser a "resposta" que destrava a própria espera.
 * Devolve quantas acordou.
 */
export async function acordarEsperasPorResposta(admin: SupabaseClient, row: EventRow): Promise<number> {
  const contactId = typeof row.payload?.contact_id === "string" ? row.payload.contact_id : null;
  if (!contactId) return 0;
  const { data } = await admin
    .from("automation_rule_runs")
    .select("id, state, status")
    .eq("organization_id", row.organization_id)
    .eq("contact_id", contactId)
    .in("status", ["waiting", "waiting_reply"]);
  const texto = typeof row.payload?.body_preview === "string" ? row.payload.body_preview : "";
  let n = 0;
  for (const run of (data ?? []) as Array<{ id: string; state: Record<string, unknown>; status: string }>) {
    // "Parar se o cliente responder" vale em qualquer espera, não só na de resposta.
    if (lerPolitica(run.state?.politica).cancelar_ao_responder) {
      await cancelarRun(admin, row.organization_id, run.id, "cliente_respondeu", run.status);
      continue;
    }
    if (run.status !== "waiting_reply") continue;
    const saveTo = (run.state?.aguardando_resposta as { save_to?: string | null } | undefined)?.save_to;
    const state: Record<string, unknown> = { ...run.state, resposta_recebida: "true", ultima_resposta: texto };
    if (saveTo) state[saveTo] = texto;
    delete state.aguardando_resposta;
    const { error, count } = await admin
      .from("automation_rule_runs")
      .update(
        { status: "waiting", state, next_eval_at: new Date().toISOString(), updated_at: new Date().toISOString() },
        { count: "exact" },
      )
      .eq("id", run.id)
      .eq("organization_id", row.organization_id)
      .eq("status", "waiting_reply");
    if (error) logger.error("[automation.run] não acordou a espera", { run_id: run.id, error: error.message });
    else n += count ?? 0;
  }
  return n;
}
