/**
 * HÁ QUEM ATENDA ESTA SESSÃO? — o portão de custo do dreno do agent-engine
 * (`lib/agent-engine/edge/crm/drain.ts`), numa função só.
 *
 * O dreno pergunta isto antes de enfileirar o turno, e pula o evento quando a
 * resposta é não: sem agente publicado para a sessão e sem roteador que possa
 * resolver alguém, "pausei o agente" tem de significar "parou de gastar".
 *
 * Mora fora do dreno porque o worker de clima fazia a MESMA pergunta, e as
 * duas cópias divergiram uma vez neste repositório (o resolvedor do worker
 * elegia o agente único da empresa publicado em OUTRO número, e o dreno pulava
 * o turno ali). O segundo chamador saiu em 09/12/2026; a função fica onde está,
 * e o portão em si é congelado em
 * `tests/invariants/portao-de-capacidade-mede-quem-executa.test.ts`.
 *
 * `null` quando o banco não devolve linha — o que um `select exists(...)` não
 * faz. O dreno segue nesse caso (o comportamento de sempre).
 *
 * A PAUSA pela tela grava só `paused_at` — a versão segue publicada e o
 * ponteiro fica —, então este portão abre e o turno sai na pausa
 * (`inbound-turn.ts`, `pausedAt`). A pausa no dreno é outra frente.
 */
import type pg from "pg";

export async function haQuemAtendaASessao(
  db: Pick<pg.Pool, "query">,
  organizationId: string,
  channelSessionId: string,
): Promise<boolean | null> {
  const { rows } = await db.query<{ tem_agente: boolean; tem_roteador: boolean }>(
    `select
       exists(
         select 1 from ai_agents a
         join ai_agent_versions v on v.id = a.published_version_id
         where a.organization_id = $1 and a.archived_at is null
           and v.status = 'published' and v.channel_session_id = $2
       ) as tem_agente,
       exists(
         select 1 from ai_routers r
         where r.organization_id = $1 and r.is_active
           and r.channel_session_id = $2
           and (
             -- O fallback e os membros contam pelo que PODEM EXECUTAR, não por
             -- existirem. A versão anterior media fallback_agent_id is not null
             -- e a existência de LINHA em ai_router_members — e as duas
             -- sobrevivem a arquivar ou despublicar o agente. Um roteador cujos
             -- membros não tinham mais versão publicada continuava abrindo o
             -- portão: a organização pagava o classificador e o turno inteiro
             -- por mensagem recebida, para responder pelo genérico.
             -- O predicado aqui é o MESMO que loadConversationAgentConfigById
             -- aplica na hora de executar (agent-config.ts) — é o que garante
             -- que o portão não promete um agente que o resolvedor vai recusar.
             exists (
               select 1 from ai_agents fa
               join ai_agent_versions fv on fv.id = fa.published_version_id
               where fa.id = r.fallback_agent_id and fa.organization_id = $1
                 and fa.archived_at is null and fv.status = 'published'
             )
             or exists (
               select 1 from ai_router_members m
               join ai_agents ma on ma.id = m.agent_id
               join ai_agent_versions mv on mv.id = ma.published_version_id
               where m.router_id = r.id and ma.organization_id = $1
                 and ma.archived_at is null and mv.status = 'published'
             )
           )
       ) as tem_roteador`,
    [organizationId, channelSessionId],
  );
  const cap = rows[0];
  return cap === undefined ? null : cap.tem_agente || cap.tem_roteador;
}
