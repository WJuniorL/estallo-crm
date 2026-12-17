/**
 * Converte os fluxos de follow-up em regras de automação (e faz a virada).
 *
 *   tsx --env-file=.env scripts/converter-followups.ts            # SIMULA (padrão)
 *   tsx --env-file=.env scripts/converter-followups.ts --aplicar  # grava
 *
 * Na virada, numa transação por organização: cria a regra, desativa o fluxo,
 * cancela as execuções vivas dele e os envios pendentes delas, e liga a regra —
 * os dois motores nunca ficam ativos para o mesmo fluxo. Repetir não duplica
 * (`automation_rules.converted_from_flow_id`). Conversão com perda nasce
 * DESLIGADA, com aviso na Central dizendo o que revisar.
 *
 * Conexão: `SUPABASE_DB_URL`. Roteiros de atendimento ficam de fora.
 */
import pg from "pg";

import { SQL_MARCAR_JA_ATENDIDOS } from "../lib/automation/converter-followup-atendidos";
import {
  converterFluxo,
  type AmbienteDaConversao,
  type Conversao,
} from "../lib/automation/converter-followup";
import { flowGraphSchema } from "../lib/followup/graph-schema";

const APLICAR = process.argv.includes("--aplicar");

interface Fluxo {
  id: string;
  organization_id: string;
  name: string;
  status: string;
  handoff_policy: string | null;
  trigger_config: unknown;
  graph: unknown;
}

async function ambienteDaOrg(
  db: pg.PoolClient,
  org: string,
): Promise<(fluxoId: string) => AmbienteDaConversao> {
  const etapas = await db.query<{ id: string; pipeline_id: string }>(
    "select id, pipeline_id from crm_stages where organization_id = $1",
    [org],
  );
  const canais = await db.query<{ id: string }>(
    "select id from channel_sessions where organization_id = $1 and provider = 'waha' and status = 'WORKING' and archived_at is null",
    [org],
  );
  const agentes = await db.query<{
    agent_id: string;
    followup: { enabled?: boolean; flow_pointer_ids?: string[] } | null;
  }>(
    "select agent_id, followup from ai_agent_versions where organization_id = $1 and status = 'published' order by agent_id",
    [org],
  );
  const funilDaEtapa = new Map(etapas.rows.map((e) => [e.id, e.pipeline_id]));
  const unicos = [...new Set(agentes.rows.map((a) => a.agent_id))];
  return (fluxoId) => ({
    funilDaEtapa,
    channelSessionId: canais.rows.length === 1 ? canais.rows[0]!.id : null,
    // O agente que arma o fluxo; sem ele, o único publicado.
    agentId:
      agentes.rows.find(
        (a) => a.followup?.enabled && a.followup.flow_pointer_ids?.includes(fluxoId),
      )?.agent_id ?? (unicos.length === 1 ? unicos[0]! : null),
  });
}

async function virar(
  db: pg.PoolClient,
  fluxo: Fluxo,
  { regra, perdas }: Conversao,
): Promise<number> {
  const ligar = fluxo.status === "active" && perdas.length === 0;
  const { rows } = await db.query<{ id: string }>(
    `insert into automation_rules
       (organization_id, name, trigger_event, trigger_config, conditions, condition_logic, actions, settings, is_active, converted_from_flow_id)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) returning id`,
    [
      fluxo.organization_id,
      regra.name,
      regra.trigger_event,
      JSON.stringify(regra.trigger_config),
      JSON.stringify(regra.conditions),
      regra.condition_logic,
      JSON.stringify(regra.actions),
      JSON.stringify(regra.settings),
      ligar,
      fluxo.id,
    ],
  );
  if ((fluxo.trigger_config as { kind?: string } | null)?.kind === "silence") {
    const { rowCount } = await db.query(SQL_MARCAR_JA_ATENDIDOS, [
      fluxo.organization_id,
      fluxo.id,
      rows[0]!.id,
    ]);
    if (rowCount)
      console.info(
        `    ${rowCount} contato(s) já atendido(s) pelo fluxo antigo, sem repetir a mensagem.`,
      );
  }
  await db.query(
    "update followup_flow_pointers set status = 'disabled', updated_at = now() where id = $1 and organization_id = $2",
    [fluxo.id, fluxo.organization_id],
  );
  const canceladas = await db.query<{ id: string }>(
    `update followup_enrollments
        set status = 'cancelled', cancel_reason = 'migrado_para_regras', completed_at = now(),
            next_eval_at = null, claimed_until = null, updated_at = now()
      where organization_id = $1 and pointer_id = $2 and status not in ('completed','cancelled','dead')
      returning id`,
    [fluxo.organization_id, fluxo.id],
  );
  await db.query(
    `update job_queue set status = 'done', last_error = 'migrado_para_regras'
      where organization_id = $1 and kind = 'followup_turn' and status = 'pending'
        and payload->>'followup_enrollment_id' = any($2::text[])`,
    [fluxo.organization_id, canceladas.rows.map((r) => r.id)],
  );
  if (fluxo.status === "active" && !ligar) {
    await db.query(
      `insert into agent_inbox_items (organization_id, kind, severity, title, body, ref_kind, ref_id)
       values ($1, 'capabilities_missing', 'critical', $2, $3, 'automation_rule', $4)`,
      [
        fluxo.organization_id,
        "Revise uma automação convertida do follow-up",
        `"${regra.name}" foi desligada na conversão e não está enviando nada. ${perdas.join(" ")}`,
        rows[0]!.id,
      ],
    );
  }
  return canceladas.rowCount ?? 0;
}

async function main(): Promise<void> {
  const url = process.env.SUPABASE_DB_URL;
  if (!url) throw new Error("SUPABASE_DB_URL ausente.");
  const pool = new pg.Pool({ connectionString: url, max: 1 });
  const db = await pool.connect();
  try {
    const { rows } = await db.query<Fluxo>(
      `select p.id, p.organization_id, p.name, p.status, p.handoff_policy, p.trigger_config,
              coalesce(v.graph, p.draft_graph) as graph
         from followup_flow_pointers p
         left join followup_flow_versions v on v.id = p.active_version_id and v.organization_id = p.organization_id
        where p.surface <> 'atendimento'
          and not exists (select 1 from automation_rules r
                           where r.organization_id = p.organization_id and r.converted_from_flow_id = p.id)
        order by p.organization_id, p.name`,
    );
    console.info(
      `${APLICAR ? "APLICANDO" : "SIMULAÇÃO (nada é gravado)"} — ${rows.length} fluxo(s) a converter.`,
    );

    for (const org of [...new Set(rows.map((f) => f.organization_id))]) {
      await db.query("begin");
      try {
        // A virada troca fluxos por regras: o teto do plano não pode barrar (migration 0749).
        await db.query("set local app.conversao_de_followup = 'on'");
        const ambiente = await ambienteDaOrg(db, org);
        for (const fluxo of rows.filter((f) => f.organization_id === org)) {
          const grafo = flowGraphSchema.safeParse(fluxo.graph);
          if (!grafo.success) {
            console.info(`[${fluxo.id}] ${fluxo.status}: PULADO — desenho vazio ou ilegível.`);
            continue;
          }
          const conversao = converterFluxo({ ...fluxo, graph: grafo.data }, ambiente(fluxo.id));
          const { regra, perdas } = conversao;
          console.info(
            `[${fluxo.id}] ${fluxo.status} → ${regra.trigger_event}, ${regra.actions.length} ação(ões), ` +
              `${fluxo.status === "active" && !perdas.length ? "LIGADA" : "desligada"}` +
              (perdas.length ? `\n    revisar: ${perdas.join(" ")}` : ""),
          );
          if (APLICAR) {
            const canceladas = await virar(db, fluxo, conversao);
            if (canceladas)
              console.info(`    ${canceladas} execução(ões) em andamento cancelada(s).`);
          }
        }
        await db.query("commit");
      } catch (err) {
        await db.query("rollback");
        throw err;
      }
    }
  } finally {
    db.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
