import { randomUUID } from "node:crypto";

import { recoverStuckMessages } from "@/app/api/v1/cron/recover-stuck-messages/route";
import { rodarRotinasDoMinuto } from "@/lib/automation/rotinas-do-minuto";
import { rodarWorkerDeAutomacoes } from "@/lib/automation/run-worker";
import { varrerConversasParadas } from "@/lib/automation/silencio-de-conversa";
import { drainEventLog } from "@/lib/event-log/drain";
import { ensureHandlersRegistered } from "@/lib/event-log/register-handlers";
import { logger } from "@/lib/logger";
import { runRoutingWorker } from "@/lib/routing/worker";
import { createAdminClient } from "@/lib/supabase/admin";

export type ResultadoDeTarefa = {
  id: string;
  ok: boolean;
  detalhe?: string;
};

/**
 * Roda as tarefas de minuto neste processo — sem depender do contêiner
 * `scheduler` do compose nem de um cron da hospedagem.
 */
export async function executarTickDoRelogio(): Promise<{
  tarefas: ResultadoDeTarefa[];
  mexeu: boolean;
}> {
  const admin = createAdminClient();
  const tarefas: ResultadoDeTarefa[] = [];
  let mexeu = false;

  const uma = async (id: string, fn: () => Promise<unknown>): Promise<void> => {
    try {
      const r = await fn();
      tarefas.push({ id, ok: true, detalhe: r === undefined ? undefined : JSON.stringify(r).slice(0, 400) });
    } catch (err) {
      const detalhe = err instanceof Error ? err.message : String(err);
      logger.warn("[relogio] tarefa falhou", { id, error: detalhe });
      tarefas.push({ id, ok: false, detalhe });
    }
  };

  await uma("event-log-drain", async () => {
    ensureHandlersRegistered();
    const summary = await drainEventLog(admin);
    if (summary.done > 0 || summary.failed > 0 || summary.dead > 0) mexeu = true;
    return summary;
  });

  await uma("automation-worker", async () => {
    const paradas = await varrerConversasParadas(admin);
    const r = await rodarWorkerDeAutomacoes(admin);
    const rotinas = await rodarRotinasDoMinuto(admin, randomUUID());
    if (r.reclamados > 0 || paradas.emitidos > 0 || rotinas.roteiros_expirados > 0) mexeu = true;
    return { ...r, conversas_paradas: paradas.emitidos, ...rotinas };
  });

  await uma("routing-worker", async () => {
    const summary = await runRoutingWorker();
    return summary;
  });

  await uma("recover-stuck-messages", async () => {
    const summary = await recoverStuckMessages(admin, new Date(), "relogio");
    if (summary.failed > 0) mexeu = true;
    return summary;
  });

  // Por último: a raia lenta (assistente Otis) espera o modelo.
  await uma("event-log-drain-lento", async () => {
    const summary = await drainEventLog(admin, { raia: "lenta", limit: 1 });
    if (summary.done > 0 || summary.failed > 0 || summary.dead > 0) mexeu = true;
    return summary;
  });

  return { tarefas, mexeu };
}
