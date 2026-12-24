import type { JobClaim } from "@/lib/agent-engine/queue/claim";
import { AsyncLocalStorage } from "node:async_hooks";
import type { Queryable } from "@/lib/agent-engine/queue/queue";
import type { SupabaseClient } from "@supabase/supabase-js";
import { StaleServiceBoundaryError } from "@/lib/atendimento/fronteira";

/**
 * A trava de aquisição do follow-up: só quem ainda segura o job pode enviar.
 *
 * O nome "agenda" é herança. Este arquivo também adiava envio a quem tinha
 * compromisso marcado; a Agenda saiu do produto e essa metade saiu junto. Sem
 * `jobId` no contexto não há o que conferir.
 */
/** Somente contexto interno: não é aceito pelo schema de mensagens/tools. */
export interface ProactiveContext {
  organizationId: string;
  contactId: string;
  jobId?: string;
  jobClaim?: JobClaim;
}
const effects = new AsyncLocalStorage<{ db: Queryable; context: ProactiveContext }>();
export async function assertAgendaEffectPg(db: Queryable, c: ProactiveContext): Promise<void> {
  if (c.jobId) {
    if (!c.jobClaim) throw new StaleServiceBoundaryError();
    const { rows } = await db.query<{ current: boolean }>(
      "select fn_followup_claim_current($1,$2,$3,$4) as current",
      [c.organizationId, c.jobId, c.jobClaim.worker_id, c.jobClaim.acquired_at],
    );
    if (!rows[0]?.current) throw new StaleServiceBoundaryError();
  }
}
export async function assertAgendaEffectSupabase(
  db: SupabaseClient,
  c: ProactiveContext,
): Promise<void> {
  if (c.jobId) {
    if (!c.jobClaim) throw new StaleServiceBoundaryError();
    const { data, error } = await db.rpc("fn_followup_claim_current", {
      p_org: c.organizationId,
      p_job: c.jobId,
      p_worker: c.jobClaim.worker_id,
      p_acquired_at: c.jobClaim.acquired_at,
    });
    if (error) throw error;
    if (!data) throw new StaleServiceBoundaryError();
  }
}
export async function guardAgendaEffect(transaction?: Queryable): Promise<void> {
  const scope = effects.getStore();
  if (scope) await assertAgendaEffectPg(transaction ?? scope.db, scope.context);
}
export async function withAgendaEffect<T>(
  db: Queryable,
  context: ProactiveContext,
  action: () => Promise<T>,
): Promise<T> {
  await assertAgendaEffectPg(db, context);
  return effects.run({ db, context }, action);
}
