-- 0736 — a plataforma: margem por organização, custo anormal e teto anti-loop.
-- manifest: otis_movimentos.valor_cents (quanto a recarga custou), fn_admin_otis_uso e fn_admin_uso (o painel soma no banco: consumo, recargas, custo, mensagens e conversas por organização), fn_otis_alertar_custo_anormal (aviso de plataforma, organization_id nulo) e fn_otis_anti_loop (teto de coins por conversa em 24 h e por organização por hora: silencia só aquela conversa, sem force_human, e o saldo não a religa).

alter table public.otis_movimentos add column if not exists valor_cents integer check (valor_cents >= 0);

comment on column public.otis_movimentos.valor_cents is
  'Quanto a pessoa pagou nesta recarga, em centavos de real. NULL = não é compra, ou o valor não foi registrado.';

-- O que já foi vendido: o valor está na auditoria da confirmação.
update public.otis_movimentos m
   set valor_cents = (a.metadata->>'valor_cents')::integer
  from public.api_audit_log a
 where m.tipo = 'recarga' and m.valor_cents is null
   and a.action = 'otis.recarga_creditada' and a.organization_id = m.organization_id
   and m.chave_idem = 'recarga:' || (a.metadata->>'sessao_id')
   and a.metadata->>'valor_cents' ~ '^[0-9]+$';

-- Mesmo crédito da 0732, agora guardando o valor.
drop function if exists public.fn_otis_creditar_recarga(uuid, text, integer);

create or replace function public.fn_otis_creditar_recarga(p_org uuid, p_sessao text, p_coins integer, p_valor_cents integer default null)
returns boolean
  language plpgsql
  security definer
  set search_path to 'public', 'pg_temp'
as $$
begin
  if p_coins is null or p_coins <= 0 then raise exception 'otis: recarga sem coins'; end if;
  insert into public.otis_movimentos (organization_id, tipo, coins, chave_idem, valor_cents)
    values (p_org, 'recarga', p_coins, 'recarga:' || p_sessao, p_valor_cents)
    on conflict (organization_id, chave_idem) do nothing;
  if not found then return false; end if;

  update public.otis_saldos set recarga_coins = recarga_coins + p_coins, updated_at = now()
   where organization_id = p_org;
  if not found then
    insert into public.otis_movimentos (organization_id, tipo, coins, chave_idem)
      values (p_org, 'ajuste', -p_coins, 'recarga_guardada:' || p_sessao);
  end if;
  return true;
end $$;

revoke execute on function public.fn_otis_creditar_recarga(uuid, text, integer, integer) from public, anon, authenticated;
grant execute on function public.fn_otis_creditar_recarga(uuid, text, integer, integer) to service_role;

-- Mensagens, conversas e consumo por organização e por dia, somados NO BANCO:
-- pela REST o PostgREST corta em 1000 linhas e o painel mostrava menos do que
-- houve. Fora da conta: a conversa com o Otis e, nas mensagens, contato pessoal.
create or replace function public.fn_admin_uso(p_desde timestamptz, p_org uuid default null)
returns jsonb
  language sql
  stable
  security definer
  set search_path to 'public', 'pg_temp'
as $$
  with linhas as (
    select m.organization_id as org, (m.created_at at time zone 'UTC')::date as dia,
           count(*) as mensagens, 0::bigint as conversas, 0::bigint as invocacoes, 0::bigint as tokens, 0::numeric as custo_cents
      from public.messages m
      left join public.channel_sessions s on s.id = m.channel_session_id
      left join public.contacts k on k.id = m.contact_id
     where m.created_at >= p_desde and (p_org is null or m.organization_id = p_org)
       and s.provider is distinct from 'otis' and k.is_personal is not true
     group by 1, 2
    union all
    select c.organization_id, (c.created_at at time zone 'UTC')::date, 0, count(*), 0, 0, 0
      from public.conversations c
     where c.created_at >= p_desde and (p_org is null or c.organization_id = p_org)
       and c.otis_user_id is null
     group by 1, 2
    union all
    select l.organization_id, (l.created_at at time zone 'UTC')::date, 0, 0, count(*),
           coalesce(sum(l.input_tokens + l.output_tokens), 0), coalesce(sum(l.cost_cents), 0)
      from public.llm_calls l
     where l.created_at >= p_desde and (p_org is null or l.organization_id = p_org)
     group by 1, 2
  ),
  somas as (
    select grouping(org) as sem_org, org, dia,
           sum(mensagens) as mensagens, sum(conversas) as conversas, sum(invocacoes) as invocacoes,
           sum(tokens) as tokens, sum(custo_cents) as custo_cents
      from linhas
     group by grouping sets ((org), (dia))
  )
  select jsonb_build_object(
    'organizacoes', coalesce((select jsonb_object_agg(org, to_jsonb(s) - 'sem_org' - 'org' - 'dia') from somas s where sem_org = 0), '{}'::jsonb),
    'dias', coalesce((select jsonb_object_agg(dia, to_jsonb(s) - 'sem_org' - 'org' - 'dia') from somas s where sem_org = 1), '{}'::jsonb)
  );
$$;

revoke execute on function public.fn_admin_uso(timestamptz, uuid) from public, anon, authenticated;
grant execute on function public.fn_admin_uso(timestamptz, uuid) to service_role;

-- A visão de plataforma, uma linha por organização com movimento no período.
-- Compra feita com a chave de TESTE (sessão cs_test_) não é receita: fica fora.
create or replace function public.fn_admin_otis_uso(p_desde timestamptz)
returns table (
  organization_id uuid,
  coins_consumidos numeric,
  coins_assistente numeric,
  chamadas bigint,
  chamadas_sem_custo bigint,
  custo_cents numeric,
  custo_assistente_cents numeric,
  coins_vendidos bigint,
  recargas_cents bigint,
  recargas_sem_valor bigint
)
  language sql
  stable
  security definer
  set search_path to 'public', 'pg_temp'
as $$
  with uso as (
    select c.organization_id,
           coalesce(sum(c.coins), 0) as coins_consumidos,
           coalesce(sum(c.coins) filter (where c.origem_do_consumo = 'assistente_otis'), 0) as coins_assistente,
           count(*) filter (where c.status = 'ok') as chamadas,
           count(*) filter (where c.status = 'ok' and c.cost_cents is null) as chamadas_sem_custo,
           coalesce(sum(c.cost_cents), 0) as custo_cents,
           coalesce(sum(c.cost_cents) filter (where c.origem_do_consumo = 'assistente_otis'), 0) as custo_assistente_cents
      from public.llm_calls c
     where c.created_at >= p_desde
     group by c.organization_id
  ),
  vendas as (
    select m.organization_id,
           sum(m.coins) as coins_vendidos,
           coalesce(sum(m.valor_cents), 0) as recargas_cents,
           count(*) filter (where m.valor_cents is null) as recargas_sem_valor
      from public.otis_movimentos m
     where m.tipo = 'recarga' and m.created_at >= p_desde
       and m.chave_idem not like 'recarga:cs\_test\_%'
     group by m.organization_id
  )
  select coalesce(u.organization_id, v.organization_id),
         coalesce(u.coins_consumidos, 0), coalesce(u.coins_assistente, 0),
         coalesce(u.chamadas, 0), coalesce(u.chamadas_sem_custo, 0),
         coalesce(u.custo_cents, 0), coalesce(u.custo_assistente_cents, 0),
         coalesce(v.coins_vendidos, 0), coalesce(v.recargas_cents, 0), coalesce(v.recargas_sem_valor, 0)
    from uso u
    full join vendas v on v.organization_id = u.organization_id
$$;

revoke execute on function public.fn_admin_otis_uso(timestamptz) from public, anon, authenticated;
grant execute on function public.fn_admin_otis_uso(timestamptz) to service_role;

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
    'otis_anti_loop',
    'otis_custo_anormal',
    'other'
  ));

-- Custo anormal: últimas 24 h acima de `p_fator` vezes a média diária dos 14
-- dias anteriores E acima do piso. O aviso é da PLATAFORMA (organization_id
-- nulo, a empresa não o vê); ref_id guarda a organização. Um aberto por
-- organização, no máximo um por dia; fecha sozinho quando o consumo normaliza.
create or replace function public.fn_otis_alertar_custo_anormal(p_fator numeric, p_piso_cents numeric)
returns integer
  language plpgsql
  security definer
  set search_path to 'public', 'pg_temp'
as $$
declare
  r record;
  v_anormais uuid[] := '{}';
  v_novos integer := 0;
begin
  -- Duas rodadas ao mesmo tempo abririam o mesmo aviso duas vezes.
  perform pg_advisory_xact_lock(hashtext('otis_custo_anormal'));
  for r in
    select c.organization_id as org, o.display_name as nome,
           coalesce(sum(c.cost_cents) filter (where c.created_at >= now() - interval '24 hours'), 0) as hoje,
           coalesce(sum(c.cost_cents) filter (where c.created_at < now() - interval '24 hours'), 0) / 14 as media
      from public.llm_calls c
      join public.organizations o on o.id = c.organization_id
     where c.created_at >= now() - interval '15 days'
     group by c.organization_id, o.display_name
  loop
    continue when r.hoje < p_piso_cents or r.hoje <= p_fator * r.media;
    v_anormais := v_anormais || r.org;
    continue when exists (
      select 1 from public.agent_inbox_items i
       where i.organization_id is null and i.kind = 'otis_custo_anormal' and i.ref_id = r.org
         and (i.status <> 'resolved' or i.created_at > now() - interval '24 hours'));
    insert into public.agent_inbox_items (organization_id, kind, severity, title, body, ref_kind, ref_id)
    values (null, 'otis_custo_anormal', 'warn', r.nome,
      format('Custo de IA fora do normal. Últimas 24 h: US$ %s. Média por dia nos 14 dias anteriores: US$ %s.',
             round(r.hoje / 100, 2), round(r.media / 100, 2)),
      'organization', r.org);
    v_novos := v_novos + 1;
  end loop;

  update public.agent_inbox_items set status = 'resolved', resolved_at = now()
   where organization_id is null and kind = 'otis_custo_anormal' and status <> 'resolved'
     and not (ref_id = any (v_anormais));
  return v_novos;
end $$;

revoke execute on function public.fn_otis_alertar_custo_anormal(numeric, numeric) from public, anon, authenticated;
grant execute on function public.fn_otis_alertar_custo_anormal(numeric, numeric) to service_role;

alter table public.conversations
  add column if not exists anti_loop_em timestamptz;

comment on column public.conversations.anti_loop_em is
  'Última vez que o teto anti-loop desligou o automático desta conversa (migration 0736). A contagem recomeça daqui: quem devolve a conversa à IA não é barrado pelo consumo antigo.';

alter table public.passagens_de_atendimento
  drop constraint if exists passagens_de_atendimento_motivo_codigo_check;
alter table public.passagens_de_atendimento
  add constraint passagens_de_atendimento_motivo_codigo_check
  check (motivo_codigo in (
    'requested_human','suspected_optout','orcamento_de_ia','low_sentiment',
    'low_confidence','critical_stage','legal_mention','refund_mention',
    'caso_escalado','otis_coins_zerado','limite_anti_loop'));

-- O teto anti-loop. Mesmo desligamento da 0731 (silêncio, fila humana, nota
-- interna, sem force_human, nada ao cliente), SEM coins_silenciada_em: o saldo
-- que volta não religa. Só uma pessoa religa. Limite 0 = aquele teto desligado.
create or replace function public.fn_otis_anti_loop(p_org uuid, p_conversation uuid, p_max_conversa integer, p_max_org_hora integer)
returns boolean
  language plpgsql
  security definer
  set search_path to 'public', 'pg_temp'
as $$
declare
  v_contato uuid;
  v_desde timestamptz;
  v_por_conversa boolean := false;
  v_es boolean;
begin
  select contact_id, greatest(now() - interval '24 hours', coalesce(anti_loop_em, '-infinity'))
    into v_contato, v_desde
    from public.conversations where organization_id = p_org and id = p_conversation;
  if not found then return false; end if;

  if p_max_conversa > 0 then
    select coalesce(sum(coins), 0) >= p_max_conversa into v_por_conversa
      from public.llm_calls
     where organization_id = p_org and contact_id = v_contato and created_at > v_desde;
  end if;
  if not v_por_conversa then
    if p_max_org_hora <= 0 then return false; end if;
    -- Só o consumo de conversa: indexar material em lote não cala cliente.
    if (select coalesce(sum(coins), 0) from public.llm_calls
         where organization_id = p_org and contact_id is not null
           and created_at > now() - interval '1 hour') < p_max_org_hora then
      return false;
    end if;
  end if;

  update public.conversations set
    bot_silenced_until = 'infinity',
    status = case when status in ('open', 'ai_handling') then 'pending' else status end,
    status_changed_at = case when status in ('open', 'ai_handling') then now() else status_changed_at end,
    last_handoff_at = now(),
    last_handoff_reason = 'limite_anti_loop',
    anti_loop_em = now()
   where organization_id = p_org and id = p_conversation
     and not is_group
     and status not in ('closed', 'resolved', 'archived')
     and assigned_to_user_id is null and assignee_kind is distinct from 'user'
     and (bot_silenced_until is null or bot_silenced_until <= now())
     and not contato_trava_humano;
  if not found then return false; end if;

  select coalesce(locale, '') like 'es%' into v_es from public.organizations where id = p_org;

  insert into public.conversation_notes (organization_id, conversation_id, body, created_by_name)
  values (p_org, p_conversation,
    case when v_es
      then 'La atención automática de esta conversación se desactivó porque usó la inteligencia artificial mucho más de lo normal (puede ser otro robot respondiendo). Responde desde aquí. No vuelve sola: devuélvela a la IA cuando quieras.'
      else 'O atendimento automático desta conversa foi desligado porque ela usou a inteligência artificial muito acima do normal (pode ser outro robô respondendo). Responda por aqui. Ele não volta sozinho: devolva para a IA quando quiser.'
    end,
    'Sistema');

  insert into public.passagens_de_atendimento
    (organization_id, contact_id, conversation_id, motor, origem, motivo_codigo, body)
  values (p_org, v_contato, p_conversation, 'engine', 'teto_de_gasto', 'limite_anti_loop',
    case when v_es
      then 'La conversación superó el límite de uso automático. El cliente no pidió una persona y no recibió ningún aviso.'
      else 'A conversa passou do limite de uso automático. O cliente não pediu uma pessoa e não recebeu aviso nenhum.'
    end);

  -- Um item por conversa; no teto da organização, um por hora basta.
  insert into public.agent_inbox_items (organization_id, kind, severity, title, body, ref_kind, ref_id)
  select p_org, 'otis_anti_loop', 'warn',
         'Atendimento automático desligado por uso acima do normal',
         case when v_por_conversa
           then 'Uma conversa passou do limite de uso em 24 horas e foi para a fila humana. As outras seguem no automático.'
           else 'A empresa passou do limite de uso em uma hora. As conversas que chegam vão para a fila humana até o ritmo baixar.'
         end,
         'conversation', p_conversation
   where not exists (
     select 1 from public.agent_inbox_items
      where organization_id = p_org and kind = 'otis_anti_loop' and status <> 'resolved'
        and (ref_id = p_conversation or (not v_por_conversa and created_at > now() - interval '1 hour')));

  return true;
end $$;

revoke execute on function public.fn_otis_anti_loop(uuid, uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.fn_otis_anti_loop(uuid, uuid, integer, integer) to service_role;

notify pgrst, 'reload schema';
