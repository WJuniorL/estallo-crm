/**
 * GET/POST /api/v1/cron/automation-worker — o relógio das regras que esperam.
 *
 * Retoma as execuções (`automation_rule_runs`) vencidas: fim de uma espera
 * (`wait`), prazo de uma resposta que não veio (`wait_for_reply`) ou janela de
 * envio que reabriu. O claim é `fn_claim_due_automation_runs`: `SKIP LOCKED`,
 * rodízio por organização, só organização `active` — a org parada não avança
 * regra nenhuma.
 *
 * Auth: Bearer INTERNAL_CRON_SECRET|INTERNAL_SECRET, fail-closed. Audit só
 * quando a rodada fez alguma coisa: 1×/min sem nada para fazer não é mutação.
 */
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";

import { ok, fail } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { autorizaCron } from "@/lib/auth/cron-auth";
import { rodarWorkerDeAutomacoes } from "@/lib/automation/run-worker";
import { logger } from "@/lib/logger";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

async function handle(req: NextRequest): Promise<Response> {
  const requestId = randomUUID();
  if (!autorizaCron(req)) {
    return fail("forbidden", "Cron secret missing or invalid.", 403, { requestId });
  }
  try {
    const resumo = await rodarWorkerDeAutomacoes(createAdminClient());
    if (resumo.reclamados > 0) {
      void audit({
        action: "automation.worker_run",
        organizationId: null,
        bypassedRls: true,
        metadata: { ...resumo },
        requestId,
      });
    }
    return ok(resumo, { requestId });
  } catch (err) {
    logger.error("[cron.automation-worker] falhou", { error: err instanceof Error ? err.message : String(err) });
    return fail("internal_error", "Falha ao retomar as automações.", 500, { requestId });
  }
}

export const GET = handle;
export const POST = handle;
