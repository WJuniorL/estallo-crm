/**
 * Relógio do pipeline webhook → automação → 1º envio.
 *
 * NÃO depende de agendador externo: onde não há cron de minuto, o dreno de
 * eventos não roda a tempo. Este código corre DENTRO do POST (captação ou
 * inbound).
 *
 * O crontab da VPS continua existindo como rede de segurança; não é requisito
 * desta jornada. Falha aqui nunca vira 5xx do webhook.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { env } from "@/lib/env";
import { drainEventLog } from "@/lib/event-log/drain";
import { comOrigemDeRequest } from "@/lib/event-log/origem-do-dreno";
import { ensureHandlersRegistered } from "@/lib/event-log/register-handlers";
import { logger } from "@/lib/logger";

export type SinalDeInbound = {
  organizationId: string;
  contactId: string;
  messageId?: string | null;
  texto?: string | null;
};

/**
 * Há um `worker` drenando o `event_log` em laço (poll de 1 s com trabalho e 10 s
 * ocioso)? Quem declara é o compose que sobe o `worker` ao lado do `app` —
 * `docker-compose.prod.yml` e `docker-compose.local.yml`. Ausente (dev com
 * `npm run dev`, e2e, deploy sem worker) é "não", e o dreno inline continua
 * global como sempre foi.
 */
function workerDrenaOEventLog(): boolean {
  return /^(1|true|on|yes|sim)$/i.test(env.EVENT_LOG_WORKER_DRAINS.trim());
}

/**
 * Drena o `event_log` dentro do request. Com worker drenando, a mensagem não
 * leva para dentro do tempo do webhook o trabalho de QUALQUER organização
 * (indexação de PDF, mídia, push, as automações): o worker alcança o evento em
 * segundos. Sem worker, este dreno é a única coisa que roda os handlers a tempo,
 * e continua global.
 */
export async function drenarEventosDoInbound(admin: SupabaseClient, inbound?: SinalDeInbound): Promise<void> {
  if (inbound && workerDrenaOEventLog()) return;
  try {
    ensureHandlersRegistered();
    // ⚠️ MARCADO COMO "dentro de requisição". Este dreno roda no meio do
    // webhook de mensagem, e o webhook do WhatsApp tem timeout e REENTREGA:
    // um handler que fale com um terceiro pela rede aqui pode transformar uma
    // mensagem entregue numa mensagem reentregue — e a reentrega dispara o
    // agente de novo. Quem precisa dessa informação a lê por `origemDoDreno()`
    // e se adia; quem não precisa não muda uma linha.
    const drain = await comOrigemDeRequest(() => drainEventLog(admin));
    logger.info("[dev.pipeline] event-log-drain", { ...drain });
  } catch (err) {
    logger.warn("[dev.pipeline] drain falhou (lead/mensagem já gravados)", {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

export async function acelerarPipelineDeEventos(admin: SupabaseClient, inbound?: SinalDeInbound): Promise<void> {
  await drenarEventosDoInbound(admin, inbound);
}

export async function kickLocalPipeline(admin: SupabaseClient): Promise<void> {
  await acelerarPipelineDeEventos(admin);
}
