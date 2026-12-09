import type pg from 'pg';
import type { TurnAgentResolution } from './resolve-turn-agent';
import { logger } from '@/lib/logger';

/**
 * Sem texto de cliente: a linha explica qual agente o roteador escolheu, com
 * que confiança, e quanto a classificação custou.
 *
 * Houve uma segunda camada de decisão ao lado do classificador, que às vezes
 * roteava sozinha; ela saiu do produto em 09/12/2026 (migration 0726). As
 * colunas dela FICARAM na tabela — migration aplicada não se edita, e a linha
 * histórica continua respondendo o que respondia. Hoje elas recebem o mesmo
 * valor sempre, e é por isso que não são mais parâmetro: um `modo` que só tem
 * um valor possível não é escolha de quem chama.
 */
export async function registrarDecisaoDoRoteador(db: pg.Pool, dados: {
  organizationId: string;
  routerId: string;
  conversationId: string;
  messageId: string | null;
  jobId: string;
  contextMessageCount: number;
  intentTradicional: string | null;
  resultado: TurnAgentResolution;
  tempoTotalMs: number;
}): Promise<void> {
  try {
    const { rows } = await db.query<{ cost_cents: string | number | null }>(
      `select cost_cents from public.llm_calls
       where organization_id=$1 and job_id=$2 and purpose='intent_router'
       order by created_at desc limit 1`,
      [dados.organizationId, dados.jobId],
    );
    const custoTradicional = rows[0]?.cost_cents == null ? null : Number(rows[0].cost_cents);
    await db.query(
      `insert into public.jev_router_decisions
       (organization_id,router_id,conversation_id,message_id,job_id,modo,context_message_count,
        origem,intent_tradicional,intent_final,agent_id_final,
        confianca_final,custo_jev_cents,custo_tradicional_cents,custo_incompleto,tempo_total_ms)
       values ($1,$2,$3,$4,$5,'tradicional_comparacao',$6,'tradicional',$7,$8,$9,$10,0,$11,$12,$13)
       on conflict (organization_id,router_id,message_id) where message_id is not null do nothing`,
      [dados.organizationId,dados.routerId,dados.conversationId,dados.messageId,dados.jobId,
        dados.contextMessageCount,dados.intentTradicional,dados.resultado.intentName,
        dados.resultado.config?.agentId ?? null,dados.resultado.confidence,
        custoTradicional,custoTradicional === null,dados.tempoTotalMs],
    );
  } catch {
    // Telemetria não pode impedir uma pessoa de receber resposta.
    logger.warn('Não foi possível registrar a decisão do roteador', {
      organization_id: dados.organizationId, router_id: dados.routerId,
    });
  }
}
