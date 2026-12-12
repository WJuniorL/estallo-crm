-- 0731 — Otis Coins zerado: o automático desliga por conversa e volta sozinho.
-- manifest: conversations.coins_silenciada_em, fn_otis_silenciar (único escritor: silêncio + fila humana + nota + passagem otis_coins_zerado) e fn_otis_retomar, disparada por trigger quando o saldo de otis_saldos volta a cobrir um atendimento; kind otis_coins_retomado na Central; last_index_status sem_coins para material que espera saldo. Não toca contacts.force_human nem messages.

alter table public.conversations
  add column if not exists coins_silenciada_em timestamptz;

comment on column public.conversations.coins_silenciada_em is
  'O automático desta conversa foi desligado por falta de Otis Coins (migration 0731). É o que separa este silêncio do que uma pessoa fez: só o marcado volta sozinho.';

create index if not exists conversations_coins_silenciada_idx
  on public.conversations (organization_id) where coins_silenciada_em is not null;

alter table public.passagens_de_atendimento
  drop constraint if exists passagens_de_atendimento_motivo_codigo_check;
alter table public.passagens_de_atendimento
  add constraint passagens_de_atendimento_motivo_codigo_check
  check (motivo_codigo in (
    'requested_human','suspected_optout','orcamento_de_ia','low_sentiment',
    'low_confidence','critical_stage','legal_mention','refund_mention',
    'caso_escalado','otis_coins_zerado'));

alter table public.agent_inbox_items
  drop constraint if exists agent_inbox_items_kind_check;

alter table public.agent_inbox_items
  add constraint agent_inbox_items_kind_check check (kind in (
    'appointment_outcome_required',
    'appointment_recovery_review',
    'qr_rescan',
    'routing_unassigned',
    'job_dead',
    'event_dead',
    'budget_exceeded',
    'handoff',
    'promotion_review',
    'judge_unaligned',
    'followup_dead',
    'snooze_expired',
    'next_action_ambiguous',
    'risk_backlog_seeded',
    'reactivation_expired',
    'capabilities_missing',
    'message_send_stuck',
    'midia_nao_lida',
    'channel_template_review',
    'channel_number_alert',
    'promise_unfulfilled',
    'contact_proposal_expired',
    'budget_warning',
    'conhecimento_nao_indexado',
    'voice_call_missed',
    'case_stale',
    'aviso_de_caso_nao_entregue',
    'followup_sem_agente',
    'canal_mudo_sem_numero',
    'proposal_expired_notice',
    'proposal_acceptance_rate_drop',
    'proposal_promised_not_created',
    'proposta_travada',
    'proposta_pronta_para_revisao',
    'org_reativada',
    'jev_pedido_de_humano',
    'jev_parar_de_receber',
    'canal_pausado',
    'cobranca',
    'email_de_login_trocado',
    'otis_coins_baixo',
    'otis_coins_zerado',
    'otis_coins_retomado',
    'other'
  ));

-- Material que espera saldo para ser indexado (workers/rag-indexer.ts). Não é
-- falha: o evento volta sozinho de hora em hora.
alter table public.ai_knowledge_sources
  drop constraint if exists ai_knowledge_sources_last_index_status_check;
alter table public.ai_knowledge_sources
  add constraint ai_knowledge_sources_last_index_status_check
  check (last_index_status is null or last_index_status = any (array[
    'success', 'partial', 'failed', 'indexando', 'sem_credencial', 'sem_coins'
  ]));

-- O preço de um atendimento do lado do banco. O TypeScript é `PRECO_EM_COINS.agent_turn`
-- (lib/otis/precos.ts); o invariante otis-coins-zeramento prende os dois.
create or replace function public.fn_otis_preco_do_atendimento()
returns integer
  language sql
  immutable
  set search_path to 'public', 'pg_temp'
as $$ select 5 $$;

revoke execute on function public.fn_otis_preco_do_atendimento() from public, anon, authenticated;
grant execute on function public.fn_otis_preco_do_atendimento() to service_role;

-- O ÚNICO escritor do desligamento. Quem chama é o código, e só com
-- OTIS_COINS_ENFORCEMENT=bloquear: o banco não conhece a chave. Devolve true
-- quando desligou AGORA; conversa já marcada, de humano, ou saldo que cobre
-- (ou organização sem saldo = isenta) devolvem false sem escrever nada.
create or replace function public.fn_otis_silenciar(p_org uuid, p_conversation uuid)
returns boolean
  language plpgsql
  security definer
  set search_path to 'public', 'pg_temp'
as $$
declare
  v_coins integer;
  v_contato uuid;
  v_es boolean;
begin
  -- A trava na linha do saldo serializa com a recarga: ou o desligamento vem
  -- antes e a retomada o desfaz, ou o saldo já cobre e nada é desligado.
  select franquia_coins + recarga_coins into v_coins
    from public.otis_saldos where organization_id = p_org for no key update;
  if not found or v_coins >= public.fn_otis_preco_do_atendimento() then return false; end if;

  -- contacts.force_human NÃO é tocado: é o que permite voltar sozinho.
  update public.conversations set
    bot_silenced_until = 'infinity',
    status = case when status in ('open', 'ai_handling') then 'pending' else status end,
    status_changed_at = case when status in ('open', 'ai_handling') then now() else status_changed_at end,
    last_handoff_at = now(),
    last_handoff_reason = 'saldo_de_otis_coins_zerado',
    coins_silenciada_em = now()
   where organization_id = p_org and id = p_conversation
     and coins_silenciada_em is null
     and not is_group
     and status not in ('closed', 'resolved', 'archived')
     and assigned_to_user_id is null and assignee_kind is distinct from 'user'
     and (bot_silenced_until is null or bot_silenced_until <= now())
     and not contato_trava_humano
  returning contact_id into v_contato;
  if not found then return false; end if;

  -- Dispara o aviso otis_coins_zerado da Central (trigger da 0729), uma vez por ciclo.
  update public.otis_saldos set zerado_em = now()
   where organization_id = p_org and zerado_em is null;

  select coalesce(locale, '') like 'es%' into v_es from public.organizations where id = p_org;

  -- Texto fixo, só para a equipe: conversation_notes nunca vai ao cliente.
  insert into public.conversation_notes (organization_id, conversation_id, body, created_by_name)
  values (p_org, p_conversation,
    case when v_es
      then 'Tus Otis Coins se acabaron y la atención automática de esta conversación se desactivó. Responde al cliente desde aquí. Vuelve sola cuando haya saldo.'
      else 'Seus Otis Coins acabaram e o atendimento automático desta conversa foi desligado. Responda o cliente por aqui. Ele volta sozinho quando houver saldo.'
    end,
    'Sistema');

  insert into public.passagens_de_atendimento
    (organization_id, contact_id, conversation_id, motor, origem, motivo_codigo, body)
  values (p_org, v_contato, p_conversation, 'engine', 'teto_de_gasto', 'otis_coins_zerado',
    case when v_es
      then 'Los Otis Coins se acabaron. El cliente no pidió una persona y no recibió ningún aviso.'
      else 'Os Otis Coins acabaram. O cliente não pediu uma pessoa e não recebeu aviso nenhum.'
    end);

  return true;
end $$;

revoke execute on function public.fn_otis_silenciar(uuid, uuid) from public, anon, authenticated;
grant execute on function public.fn_otis_silenciar(uuid, uuid) to service_role;

-- A volta. Idempotente pelo marcador: a segunda chamada não acha nada e não
-- avisa. Não volta o que uma pessoa tomou para si (assumiu, respondeu, pausou)
-- nem contato com trava humana; desses, só o marcador sai. A atribuição pelo
-- rodízio não é pessoa decidindo: o silêncio do saldo sai e o dono fica (a IA
-- segue fora enquanto houver dono, e volta quando ele soltar). NÃO reprocessa a
-- mensagem que ficou sem resposta: o próximo turno lê o histórico inteiro.
create or replace function public.fn_otis_retomar(p_org uuid)
returns integer
  language plpgsql
  security definer
  set search_path to 'public', 'pg_temp'
as $$
declare
  r record;
  v_voltaram integer := 0;
  v_sem_resposta integer := 0;
begin
  for r in
    select c.id, c.contact_id, c.assigned_to_user_id as dono,
           c.last_inbound_at > coalesce(c.last_outbound_at, '-infinity') as sem_resposta,
           (c.bot_silenced_until = 'infinity'
            and c.last_handoff_reason = 'saldo_de_otis_coins_zerado'
            and not c.contato_trava_humano
            -- sem dono, ou dono que o rodízio pôs
            and (c.assigned_to_user_id is null
                 or exists (select 1 from public.conversation_assignment_events e
                             where e.organization_id = p_org and e.conversation_id = c.id
                               and e.to_user_id = c.assigned_to_user_id and e.reason = 'routing'
                               and e.created_at >= c.coins_silenciada_em))
            -- alguém assumiu, transferiu ou soltou durante o saldo zero
            and not exists (select 1 from public.conversation_assignment_events e
                             where e.organization_id = p_org and e.conversation_id = c.id
                               and e.reason <> 'routing' and e.created_at >= c.coins_silenciada_em)
            -- respondeu pela caixa ou pelo celular (inclui o #off)
            and not exists (select 1 from public.messages m
                             where m.organization_id = p_org and m.conversation_id = c.id
                               and m.direction = 'outbound' and m.sent_via in ('user', 'external_device')
                               and m.created_at >= c.coins_silenciada_em)
           ) as volta
      from public.conversations c
     where c.organization_id = p_org and c.coins_silenciada_em is not null
       for update of c
  loop
    if r.volta is not true then
      update public.conversations set coins_silenciada_em = null
       where organization_id = p_org and id = r.id;
      continue;
    end if;

    update public.conversations set
      bot_silenced_until = null,
      last_handoff_at = null,
      last_handoff_reason = null,
      status = case when status = 'pending' then 'open' else status end,
      status_changed_at = case when status = 'pending' then now() else status_changed_at end,
      coins_silenciada_em = null
     where organization_id = p_org and id = r.id;

    update public.passagens_de_atendimento set reconhecido_em = now()
     where organization_id = p_org and conversation_id = r.id
       and motivo_codigo = 'otis_coins_zerado' and reconhecido_em is null;

    -- Retoma o follow-up que tenha parado por causa do silêncio.
    perform public.emit_event('ai.handoff_resolved', 'conversation', r.id,
      jsonb_build_object('conversation_id', r.id, 'contact_id', r.contact_id, 'organization_id', p_org),
      jsonb_build_object('source', 'otis_coins.retomada'), p_org);

    -- Com dono, quem atende é a pessoa: não entra na conta do aviso.
    if r.dono is null then
      v_voltaram := v_voltaram + 1;
      if r.sem_resposta then v_sem_resposta := v_sem_resposta + 1; end if;
    end if;
  end loop;

  if v_voltaram > 0 then
    insert into public.agent_inbox_items (organization_id, kind, severity, title, body)
    values (p_org, 'otis_coins_retomado', 'info', 'O atendimento automático voltou',
      format('Conversas que voltaram para o automático: %s. Com mensagem do cliente sem resposta: %s. A IA não responde mensagem antiga sozinha; confira na caixa de entrada.',
             v_voltaram, v_sem_resposta));
  end if;
  return v_voltaram;
end $$;

revoke execute on function public.fn_otis_retomar(uuid) from public, anon, authenticated;
grant execute on function public.fn_otis_retomar(uuid) to service_role;

-- Dispara de onde o saldo SOBE (virada, upgrade, recarga, qualquer escrita
-- futura) e quando a organização deixa de ter saldo (vira isenta).
create or replace function public.fn_otis_saldo_voltou()
returns trigger
  language plpgsql
  security definer
  set search_path to 'public', 'pg_temp'
as $$
begin
  if tg_op = 'DELETE' then
    -- Apagando a organização inteira não há o que retomar.
    if exists (select 1 from public.organizations where id = old.organization_id) then
      perform public.fn_otis_retomar(old.organization_id);
    end if;
  elsif new.franquia_coins + new.recarga_coins > old.franquia_coins + old.recarga_coins
    and new.franquia_coins + new.recarga_coins >= public.fn_otis_preco_do_atendimento() then
    perform public.fn_otis_retomar(new.organization_id);
  end if;
  return null;
end $$;

revoke execute on function public.fn_otis_saldo_voltou() from public, anon, authenticated;

drop trigger if exists trg_otis_saldos_retomar on public.otis_saldos;
create trigger trg_otis_saldos_retomar
  after update or delete on public.otis_saldos
  for each row execute function public.fn_otis_saldo_voltou();

notify pgrst, 'reload schema';
