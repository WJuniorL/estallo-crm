/**
 * O relógio das regras que esperam: retoma as execuções vencidas
 * (`fn_claim_due_automation_runs`) e as conduz. Uma execução que estoura 5
 * tentativas é fechada como falha — não fica girando para sempre.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import "@/lib/automation/actions/register-all";
import { buildContext } from "@/lib/automation/engine";
import { conduzirRun } from "@/lib/automation/run-driver";
import { reclamarRunsVencidos } from "@/lib/automation/run-store";
import { logger } from "@/lib/logger";

const MAX_TENTATIVAS = 5;

export interface ResumoDoWorker {
  reclamados: number;
  concluidos: number;
  falhas: number;
}

export async function rodarWorkerDeAutomacoes(admin: SupabaseClient, limite = 25): Promise<ResumoDoWorker> {
  const runs = await reclamarRunsVencidos(admin, limite);
  const resumo: ResumoDoWorker = { reclamados: runs.length, concluidos: 0, falhas: 0 };
  for (const run of runs) {
    const tentativas = (run as unknown as { attempts?: number }).attempts ?? 1;
    try {
      if (tentativas > MAX_TENTATIVAS) {
        await admin
          .from("automation_rule_runs")
          .update({ status: "failed", claimed_until: null, next_eval_at: null, completed_at: new Date().toISOString(), holds_contact: false })
          .eq("id", run.id)
          .eq("organization_id", run.organization_id);
        resumo.falhas += 1;
        continue;
      }
      await conduzirRun(admin, run, buildContext);
      resumo.concluidos += 1;
    } catch (err) {
      resumo.falhas += 1;
      logger.error("[automation.worker] execução falhou", {
        run_id: run.id,
        organization_id: run.organization_id,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
  return resumo;
}
