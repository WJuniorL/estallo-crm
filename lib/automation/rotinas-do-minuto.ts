/**
 * O que roda a cada minuto junto do relógio das automações e que NÃO é regra:
 * a varredura de confirmação de presença da agenda e o prazo dos roteiros de
 * atendimento. Moravam no cron do motor de Follow-up; quando ele saiu, vieram
 * para cá — cada uma isolada, para a falha de uma nunca parar a outra nem o
 * relógio das regras.
 *
 * Audita só quando houve efeito (ou falha): rodada vazia não é mutação.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { audit } from "@/lib/audit";
import { logger } from "@/lib/logger";
import { encerrarRoteirosVencidos } from "@/lib/roteiros/roteiro";

export type ResultadoDaVarreduraDeConfirmacao = { ok: true; avisos: number } | { ok: false; erro: string };

export interface ResumoDasRotinasDoMinuto {
  confirmation_sweep: ResultadoDaVarreduraDeConfirmacao;
  roteiros_expirados: number;
}

/**
 * Roda `fn_appointment_confirmation_sweep` sem nunca lançar. Cobre os dois jeitos
 * de falhar: `error` devolvido pelo PostgREST e exceção do próprio client (rede,
 * fetch abortado). A falha AUDITA (`falhou: true`): senão a rodada que não
 * conseguiu varrer fica idêntica, na trilha, à que não tinha aviso a abrir.
 */
export async function varrerConfirmacoesDePresenca(
  admin: SupabaseClient,
  requestId: string,
): Promise<ResultadoDaVarreduraDeConfirmacao> {
  let resultado: ResultadoDaVarreduraDeConfirmacao;
  let causa: unknown;
  try {
    const confirmation = await admin.rpc("fn_appointment_confirmation_sweep", {});
    if (confirmation.error) {
      causa = new Error(confirmation.error.message);
      resultado = { ok: false, erro: confirmation.error.message };
    } else {
      resultado = { ok: true, avisos: Number(confirmation.data) || 0 };
    }
  } catch (err) {
    causa = err;
    resultado = { ok: false, erro: err instanceof Error ? err.message : String(err) };
  }

  if (resultado.ok && resultado.avisos > 0) {
    void audit({
      action: "agenda.confirmation_sweep_run",
      organizationId: null,
      bypassedRls: true,
      requestId,
      metadata: { avisos: resultado.avisos },
    });
  }
  if (!resultado.ok) {
    logger.error("[rotinas-do-minuto] fn_appointment_confirmation_sweep falhou", { error: resultado.erro, requestId });
    avisaSentry(causa, requestId);
    void audit({
      action: "agenda.confirmation_sweep_run",
      organizationId: null,
      bypassedRls: true,
      requestId,
      metadata: { falhou: true, erro: resultado.erro },
    });
  }
  return resultado;
}

/**
 * Sentry por import DINÂMICO com `.catch`, como em `cron/webhook-log-retention`:
 * sem SENTRY_DSN a import pode nem carregar, e o aviso não pode virar a segunda
 * falha da rodada.
 */
function avisaSentry(err: unknown, requestId: string): void {
  const detalhe = err instanceof Error ? err.message : String(err);
  void import("@sentry/nextjs")
    .then((Sentry) => {
      Sentry.captureException(err instanceof Error ? err : new Error(detalhe), {
        level: "error",
        tags: { subsystem: "agenda", varredura: "confirmation_sweep" },
        extra: { request_id: requestId },
      });
    })
    .catch(() => {
      /* sem Sentry configurado: o logger.error e a linha de trilha bastam */
    });
}

/** Roteiro de atendimento com o prazo vencido (0397). Nunca lança. */
async function encerrarPrazoDosRoteiros(admin: SupabaseClient, requestId: string): Promise<number> {
  try {
    const expirados = await encerrarRoteirosVencidos(admin);
    if (expirados > 0) {
      void audit({
        action: "followup.roteiros_expirados",
        organizationId: null,
        bypassedRls: true,
        metadata: { expirados },
        requestId,
      });
    }
    return expirados;
  } catch (err) {
    logger.error("[rotinas-do-minuto] encerrarRoteirosVencidos falhou", {
      error: err instanceof Error ? err.message : String(err),
      requestId,
    });
    return 0;
  }
}

export async function rodarRotinasDoMinuto(admin: SupabaseClient, requestId: string): Promise<ResumoDasRotinasDoMinuto> {
  const confirmation_sweep = await varrerConfirmacoesDePresenca(admin, requestId);
  const roteiros_expirados = await encerrarPrazoDosRoteiros(admin, requestId);
  return { confirmation_sweep, roteiros_expirados };
}
