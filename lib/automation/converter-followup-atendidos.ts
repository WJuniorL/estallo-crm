/**
 * A regra de silêncio convertida não sabe quem o fluxo antigo já atendeu: sem isto,
 * quem está dentro da janela do gatilho (ex.: 24–48 h sem responder) recebia a primeira
 * mensagem DE NOVO no minuto em que a regra ligasse.
 *
 * A varredura (`silencio-de-conversa.ts`) dispara uma vez por episódio e guarda isso no
 * `event_log`, com a âncora = última mensagem do cliente. Aqui gravamos esse mesmo
 * registro, já consumido (`done`), para cada contato que o fluxo antigo iniciou DEPOIS
 * da âncora atual. Quem respondeu depois muda de âncora e volta a ser elegível.
 *
 * Parâmetros: $1 organização, $2 fluxo antigo, $3 regra nova. É SQL puro para o
 * invariante rodar a mesma instrução que a virada roda.
 */
export const SQL_MARCAR_JA_ATENDIDOS = `
insert into event_log (organization_id, event_type, entity_kind, entity_id, payload, metadata, status)
select a.organization_id, 'conversation.silent_for', 'contact', a.contact_id,
       jsonb_build_object(
         'rule_id', $3::text,
         'ancora', to_char(a.ancora at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
         'contact_id', a.contact_id,
         'conversation_id', a.conversation_id),
       jsonb_build_object('source', 'conversao_de_followup'),
       'done'
  from (
    select m.organization_id, m.contact_id, max(m.sent_at) as ancora,
           (array_agg(m.conversation_id order by m.sent_at desc))[1] as conversation_id
      from messages m
      join conversations c on c.id = m.conversation_id and c.organization_id = m.organization_id
     where m.organization_id = $1
       and m.direction = 'inbound'
       and m.service_revision is not null
       and c.status not in ('closed', 'archived')
       and m.contact_id in (select e.contact_id from followup_enrollments e
                             where e.organization_id = $1 and e.pointer_id = $2)
     group by m.organization_id, m.contact_id
  ) a
 where exists (select 1 from followup_enrollments e
                where e.organization_id = a.organization_id and e.pointer_id = $2
                  and e.contact_id = a.contact_id and e.started_at >= a.ancora)`;
