-- manifest: O Otis vira conversa: provider de canal 'otis', contato kind='otis', conversations.otis_user_id privado por RLS restritiva, fn_otis_conversa provisiona; mensagens dela não emitem message.* e ficam fora da métrica de atrito.

-- O Otis é uma conversa: um canal interno por organização (provider 'otis',
-- nasce arquivado, então não aparece em Conexões nem conta no plano), um contato
-- kind='otis' e uma conversa POR USUÁRIO.
--
-- A conversa nasce com is_group=true DE PROPÓSITO: é a cerca que o produto já
-- respeita para "conversa que não é atendimento" (sem demanda, roteamento, IA de
-- atendimento, follow-up, silêncio por Otis Coins, merge de contato).
-- `otis_user_id` é o que a diferencia de um grupo e a torna privada.

alter table public.contacts drop constraint if exists contacts_kind_check;
alter table public.contacts add constraint contacts_kind_check check (kind in ('person','whatsapp_group','otis'));
create unique index if not exists uq_contacts_otis
  on public.contacts (organization_id, (source_metadata->>'user_id'))
  where kind = 'otis' and is_merged_into is null;

alter table public.channel_sessions drop constraint if exists channel_sessions_provider_check;
alter table public.channel_sessions add constraint channel_sessions_provider_check
  check (provider = any (array['waha'::text, 'meta_cloud'::text, 'zernio'::text, 'wacalls'::text, 'zernio_social'::text, 'datafy'::text, 'otis'::text]));
alter table public.channel_sessions drop constraint if exists channel_sessions_provider_ref_check;
alter table public.channel_sessions add constraint channel_sessions_provider_ref_check check (
  (provider = 'waha'       and waha_session_name    is not null) or
  (provider = 'meta_cloud' and meta_phone_number_id is not null) or
  (provider in ('zernio', 'zernio_social') and zernio_account_id is not null) or
  (provider = 'wacalls'    and wacalls_session_id    is not null) or
  (provider = 'datafy'     and datafy_phone_number_id is not null) or
  (provider = 'otis')
);

create unique index if not exists uq_channel_sessions_otis
  on public.channel_sessions (organization_id) where provider = 'otis';

alter table public.conversations
  add column if not exists otis_user_id uuid references auth.users(id) on delete cascade;
create unique index if not exists uq_conversations_otis
  on public.conversations (organization_id, otis_user_id) where otis_user_id is not null;
-- Nunca tem dono nem deixa de ser "não é atendimento": barra assumir, transferir e rodízio.
alter table public.conversations drop constraint if exists conversations_otis_check;
alter table public.conversations add constraint conversations_otis_check
  check (otis_user_id is null or (is_group and assigned_to_user_id is null and assignee_kind is null));

-- ── Privacidade: a conversa com o Otis é só de quem fala com ele ─────────────
-- RESTRICTIVE: soma por E com todas as outras policies, inclusive a de
-- gerente/admin e a do administrador da plataforma.
drop policy if exists conversations_otis_privada_select on public.conversations;
create policy conversations_otis_privada_select on public.conversations
  as restrictive for select to authenticated
  using (otis_user_id is null or otis_user_id = (select auth.uid()));
drop policy if exists conversations_otis_privada_insert on public.conversations;
create policy conversations_otis_privada_insert on public.conversations
  as restrictive for insert to authenticated
  with check (otis_user_id is null or otis_user_id = (select auth.uid()));
drop policy if exists conversations_otis_privada_update on public.conversations;
create policy conversations_otis_privada_update on public.conversations
  as restrictive for update to authenticated
  using (otis_user_id is null or otis_user_id = (select auth.uid()))
  with check (otis_user_id is null or otis_user_id = (select auth.uid()));
drop policy if exists conversations_otis_privada_delete on public.conversations;
create policy conversations_otis_privada_delete on public.conversations
  as restrictive for delete to authenticated
  using (otis_user_id is null or otis_user_id = (select auth.uid()));

-- O dono lê a própria mesmo com visibility_mode='own' (ela não tem responsável).
drop policy if exists conversations_select_otis on public.conversations;
create policy conversations_select_otis on public.conversations
  for select to authenticated
  -- `is not null` primeiro: sem ele `null = x` não corta o AND, e fn_user_org_ids()
  -- rodava para toda conversa de cliente.
  using (otis_user_id is not null and otis_user_id = (select auth.uid())
         and organization_id in (select public.fn_user_org_ids()));

-- O dono vem copiado para a própria mensagem: a policy compara uma coluna, sem
-- subconsulta nem função por linha (a versão com subconsulta custava +50% nas
-- métricas de 90 dias). Quem preenche é o gatilho, SEMPRE a partir da conversa:
-- o valor que o cliente mandar é descartado. SECURITY DEFINER porque, pela RLS
-- acima, o intruso não enxerga a conversa alheia e o gatilho gravaria nulo.
alter table public.messages add column if not exists otis_user_id uuid;

create or replace function public.fn_otis_dono_da_mensagem()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.otis_user_id := (select c.otis_user_id from public.conversations c where c.id = new.conversation_id);
  return new;
end $$;
revoke execute on function public.fn_otis_dono_da_mensagem() from public, anon, authenticated;
drop trigger if exists trg_otis_dono_da_mensagem on public.messages;
create trigger trg_otis_dono_da_mensagem
  before insert or update of conversation_id, otis_user_id on public.messages
  for each row execute function public.fn_otis_dono_da_mensagem();

drop policy if exists messages_otis_privada_select on public.messages;
create policy messages_otis_privada_select on public.messages
  as restrictive for select to authenticated
  using (otis_user_id is null or otis_user_id = (select auth.uid()));
drop policy if exists messages_otis_privada_insert on public.messages;
create policy messages_otis_privada_insert on public.messages
  as restrictive for insert to authenticated
  with check (otis_user_id is null or otis_user_id = (select auth.uid()));
drop policy if exists messages_otis_privada_update on public.messages;
create policy messages_otis_privada_update on public.messages
  as restrictive for update to authenticated
  using (otis_user_id is null or otis_user_id = (select auth.uid()))
  with check (otis_user_id is null or otis_user_id = (select auth.uid()));
drop policy if exists messages_otis_privada_delete on public.messages;
create policy messages_otis_privada_delete on public.messages
  as restrictive for delete to authenticated
  using (otis_user_id is null or otis_user_id = (select auth.uid()));

-- Sem isto um atendente marcaria a conversa de um cliente como "minha com o Otis"
-- pelo PostgREST e a esconderia de todo mundo. Quem escreve a coluna é o servidor.
create or replace function public.fn_otis_dono_so_pelo_servidor()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null
     and new.otis_user_id is distinct from (case when tg_op = 'UPDATE' then old.otis_user_id end) then
    raise exception 'otis_user_id_so_pelo_servidor' using errcode = '42501';
  end if;
  return new;
end $$;
revoke execute on function public.fn_otis_dono_so_pelo_servidor() from public, anon, authenticated;
drop trigger if exists trg_otis_dono_so_pelo_servidor on public.conversations;
create trigger trg_otis_dono_so_pelo_servidor
  before insert or update of otis_user_id on public.conversations
  for each row execute function public.fn_otis_dono_so_pelo_servidor();

-- ── Provisionamento: idempotente, só service_role (a rota passa o usuário da sessão) ──
create or replace function public.fn_otis_conversa(p_org uuid, p_user uuid)
returns table (conversation_id uuid, criada boolean)
language plpgsql security definer set search_path = public as $$
declare
  v_conv uuid;
  v_canal uuid;
  v_contato uuid;
begin
  if not exists (select 1 from public.user_organizations u
                  where u.organization_id = p_org and u.user_id = p_user and u.revoked_at is null) then
    raise exception 'otis_usuario_fora_da_organizacao' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_org::text, 734));

  select c.id into v_conv from public.conversations c
   where c.organization_id = p_org and c.otis_user_id = p_user;
  if v_conv is not null then
    return query select v_conv, false;
    return;
  end if;

  select s.id into v_canal from public.channel_sessions s
   where s.organization_id = p_org and s.provider = 'otis';
  if v_canal is null then
    -- archived_at: o canal não é do cliente. Fora de Conexões, seletores, vigias
    -- e do limite de canais do plano (a trava ignora arquivado).
    insert into public.channel_sessions
      (organization_id, provider, status, display_name, webhook_secret_encrypted, archived_at)
    values (p_org, 'otis', 'WORKING', 'Otis', '\x00'::bytea, now())
    returning id into v_canal;
  end if;

  select c.id into v_contato from public.contacts c
   where c.organization_id = p_org and c.kind = 'otis' and c.is_merged_into is null
     and c.source_metadata->>'user_id' = p_user::text;
  if v_contato is null then
    insert into public.contacts (organization_id, kind, name, display_name, source, source_metadata)
    values (p_org, 'otis', 'Otis', 'Otis', 'otis', jsonb_build_object('user_id', p_user))
    returning id into v_contato;
  end if;

  insert into public.conversations
    (organization_id, contact_id, channel_session_id, status, is_group, group_chat_id, otis_user_id)
  values (p_org, v_contato, v_canal, 'open', true, 'otis:' || p_user::text, p_user)
  returning id into v_conv;
  return query select v_conv, true;
end $$;
revoke execute on function public.fn_otis_conversa(uuid, uuid) from public, anon, authenticated;
grant execute on function public.fn_otis_conversa(uuid, uuid) to service_role;

create or replace function public.fn_emit_message_event() returns trigger
language plpgsql set search_path to 'public', 'pg_temp' as $$
declare
  v_event text;
  v_otis uuid;
begin
  -- A conversa com o Otis não emite message.*: nenhum push, webhook, automação ou
  -- IA de atendimento a vê, e o texto não vai para o event_log. O único evento é
  -- a pergunta, que o assistente consome.
  select c.otis_user_id into v_otis from public.conversations c
   where c.id = new.conversation_id and c.organization_id = new.organization_id;
  if v_otis is not null then
    if new.direction = 'outbound' and new.sent_by_user_id = v_otis then
      perform public.fn_log_event(new.organization_id, 'otis.mensagem_enviada',
        jsonb_build_object('message_id', new.id, 'conversation_id', new.conversation_id));
    end if;
    return new;
  end if;

  if new.direction = 'inbound' then
    if exists (select 1 from public.conversations c
               where c.id = new.conversation_id and c.organization_id = new.organization_id and c.is_group) then
      v_event := 'message.group_received';
    else
      v_event := 'message.received';
    end if;
  else
    v_event := case new.status
                 when 'sending' then 'message.sending'
                 when 'sent' then 'message.sent'
                 when 'failed' then 'message.failed'
                 else 'message.outbound'
               end;
  end if;

  perform public.fn_log_event(
    new.organization_id, v_event,
    jsonb_build_object(
      'message_id', new.id, 'conversation_id', new.conversation_id,
      'contact_id', new.contact_id, 'direction', new.direction,
      'type', new.type, 'status', new.status, 'external_id', new.external_id,
      'channel_session_id', new.channel_session_id,
      'body_preview', "left"(new.body, 280)
    )
  );
  return new;
end$$;

-- Métrica de atrito não conta a conversa com o Otis (as outras só contam conversa com responsável).
create or replace function public.fn_atrito_metrics(
  p_org uuid,
  p_from timestamptz,
  p_to timestamptz,
  p_abandono_horas int default 72,
  p_repeticao_min float8 default 0.7,
  p_espera_horas int default 4
) returns jsonb
language sql stable
set search_path = public
as $$
  with
  -- DENOMINADOR DEFINITIVO: demandas encerradas na janela. Não mais os casos.
  demandas_j as (
    select d.id, d.agent_case_id, d.aberta_em, d.fechada_em, d.desfecho
      from public.demandas d
     where d.organization_id = p_org
       and d.fechada_em is not null
       and d.fechada_em >= p_from
       and d.fechada_em <  p_to
  ),
  -- Turnos: mensagens de TODAS as conversas da demanda (N:N), dentro da vida
  -- dela. Uma demanda que atravessou dois canais soma os dois.
  turnos as (
    select d.id,
           (select count(*)
              from public.demanda_conversas dc
              join public.messages m
                on m.conversation_id = dc.conversation_id
               and m.organization_id = p_org
               and m.sent_at >= d.aberta_em
               and m.sent_at <  d.fechada_em
             where dc.demanda_id = d.id) as n
      from demandas_j d
  ),
  -- Insistência: só existe onde houve caso. O payload declara o denominador
  -- próprio (`demandas_com_caso`) para o número não ser lido como se fosse
  -- sobre o total.
  insistencia as (
    select avg(c.followup_attempts)::float8 as media,
           max(c.followup_attempts)         as maximo,
           count(*)                         as base
      from demandas_j d
      join public.agent_cases c on c.id = d.agent_case_id
  ),
  humano as (
    select e.case_id, count(*) as intervencoes, min(e.created_at) as primeiro_toque
      from public.agent_case_events e
      join demandas_j d on d.agent_case_id = e.case_id
     where e.organization_id = p_org and e.actor_kind = 'human'
     group by e.case_id
  ),
  espera_fila as (
    select extract(epoch from (h.primeiro_toque - d.aberta_em)) as segundos
      from demandas_j d join humano h on h.case_id = d.agent_case_id
     where h.primeiro_toque > d.aberta_em
  ),
  retrabalho as (
    select count(distinct e.case_id) as n
      from public.agent_case_events e
      join demandas_j d on d.agent_case_id = e.case_id
     where e.organization_id = p_org
       and (e.kind = 'escalated' or e.human_action = 'escalate')
  ),
  abandono as (
    select
      count(*) filter (
        where cv.last_outbound_at >= p_from and cv.last_outbound_at < p_to
          and (cv.last_inbound_at is null or cv.last_outbound_at > cv.last_inbound_at)
          and cv.last_outbound_at < now() - make_interval(hours => p_abandono_horas)
          and cv.status not in ('resolved', 'closed')
      ) as abandonadas,
      count(*) filter (
        where cv.last_outbound_at >= p_from and cv.last_outbound_at < p_to
      ) as com_fala_nossa
      from public.conversations cv
     where cv.organization_id = p_org and cv.last_outbound_at is not null
       and cv.otis_user_id is null
  ),
  -- INVARIANTE 4, agora VERIFICÁVEL: demanda aberta sem próximo passo é o
  -- vazamento que a doutrina proíbe. Antes da 0119 isto não era enumerável.
  sem_proximo_passo as (
    select count(*) as n
      from public.demandas d
     where d.organization_id = p_org
       and d.fechada_em is null
       and d.proximo_passo is null
  ),
  demandas_abertas as (
    select count(*) as n from public.demandas d
     where d.organization_id = p_org and d.fechada_em is null
  ),
  inbounds as (
    select m.conversation_id, m.sent_at, m.body,
           lag(m.body)    over (partition by m.conversation_id order by m.sent_at) as body_anterior,
           lag(m.sent_at) over (partition by m.conversation_id order by m.sent_at) as sent_at_anterior
      from public.messages m
     where m.organization_id = p_org and m.direction = 'inbound' and m.body is not null
       and m.channel_session_id is distinct from (select x.id from public.channel_sessions x
             where x.organization_id = p_org and x.provider = 'otis')
       and m.sent_at >= p_from and m.sent_at < p_to
  ),
  repeticao as (
    select
      count(*) filter (
        where i.body_anterior is not null
          and exists (select 1 from public.messages o
                       where o.organization_id = p_org and o.conversation_id = i.conversation_id
                         and o.direction = 'outbound'
                         and o.sent_at > i.sent_at_anterior and o.sent_at < i.sent_at)
          and public.fn_atrito_jaccard(i.body, i.body_anterior) >= p_repeticao_min
      ) as repetidas,
      count(*) filter (
        where i.body_anterior is not null
          and exists (select 1 from public.messages o
                       where o.organization_id = p_org and o.conversation_id = i.conversation_id
                         and o.direction = 'outbound'
                         and o.sent_at > i.sent_at_anterior and o.sent_at < i.sent_at)
      ) as com_resposta_no_meio
      from inbounds i
  ),
  espera_calada as (
    select count(*) filter (where prox.espera_s > p_espera_horas * 3600) as caladas,
           count(*) as com_resposta,
           percentile_cont(0.9) within group (order by prox.espera_s) as p90_s
      from (
        select extract(epoch from (
                 (select min(o.sent_at) from public.messages o
                   where o.organization_id = p_org and o.conversation_id = m.conversation_id
                     and o.direction = 'outbound' and o.sent_at > m.sent_at) - m.sent_at)) as espera_s
          from public.messages m
         where m.organization_id = p_org and m.direction = 'inbound'
           and m.channel_session_id is distinct from (select x.id from public.channel_sessions x
             where x.organization_id = p_org and x.provider = 'otis')
           and m.sent_at >= p_from and m.sent_at < p_to
      ) prox
     where prox.espera_s is not null
  ),
  envios as (
    select count(*) filter (where m.sent_via = 'ai')              as por_ia,
           count(*) filter (where m.sent_via = 'automation')      as por_automacao,
           count(*) filter (where m.sent_via = 'system')          as por_integracao,
           count(*) filter (where m.sent_via = 'user')            as por_humano_no_sistema,
           count(*) filter (where m.sent_via = 'external_device') as por_humano_fora
      from public.messages m
     where m.organization_id = p_org and m.direction = 'outbound'
       and m.channel_session_id is distinct from (select x.id from public.channel_sessions x
             where x.organization_id = p_org and x.provider = 'otis')
       and m.sent_at >= p_from and m.sent_at < p_to
  ),
  vetos as (
    select count(*) filter (where t.vetoed_gate is not null) as vetados,
           count(distinct t.job_id) as execucoes
      from public.before_send_traces t
     where t.organization_id = p_org and t.created_at >= p_from and t.created_at < p_to
  ),
  descadastros as (
    select count(*) as n from public.contacts c
     where c.organization_id = p_org and c.blocked_at is not null
       and c.blocked_at >= p_from and c.blocked_at < p_to
  ),
  pedidos_humano as (
    select count(*) as n from public.crm_lead_activities a
     where a.organization_id = p_org and a.type = 'handoff_triggered'
       and a.performed_at >= p_from and a.performed_at < p_to
  ),
  -- ─── O LAÇO DE RETORNO DA PASSAGEM (migration 0294) ──────────────────────
  -- A pergunta que mede se o briefing serviu para alguma coisa: DEPOIS de a IA
  -- passar a conversa, o cliente precisou repetir o que já tinha dito? Se o
  -- contexto chegou a quem assumiu, a repetição cai; se não chegou, ela não
  -- muda — e a feature é decoração.
  --
  -- A RÉGUA, escrita para o número não envelhecer:
  --   · limiar         = `p_repeticao_min` (0.7), o MESMO do índice de
  --                      repergunta — dois limiares para o mesmo fenômeno
  --                      fariam dois números incomparáveis na mesma tela;
  --   · janela         = 24 h depois da passagem. Mais que isso já é outra
  --                      conversa; menos deixaria de fora o atendente que
  --                      assumiu no dia seguinte;
  --   · denominador    = passagens em que o cliente VOLTOU A FALAR. Sem fala
  --                      nova não há repetição a medir, e contá-las como "não
  --                      repetiu" inflaria o número para o lado bonito. É a
  --                      mesma regra de `lib/metrics/atrito.ts`: ausência de
  --                      dado é `null`, nunca `0` — e é a razão de as DUAS
  --                      chaves saírem daqui (numerador e denominador), em vez
  --                      de uma razão já calculada.
  repeticao_pos_passagem as (
    select count(*) filter (where r.repetiu) as repetidas,
           count(*)                          as medidas
      from (
        select p.id,
               exists (
                 select 1
                   from public.messages depois
                   join public.messages antes
                     on antes.organization_id = depois.organization_id
                    and antes.conversation_id = depois.conversation_id
                    and antes.direction = 'inbound'
                    and antes.body is not null
                    and antes.sent_at < p.criado_em
                  where depois.organization_id = p.organization_id
                    and depois.conversation_id = p.conversation_id
                    and depois.direction = 'inbound'
                    and depois.body is not null
                    and depois.sent_at > p.criado_em
                    and depois.sent_at < p.criado_em + interval '24 hours'
                    and public.fn_atrito_jaccard(depois.body, antes.body) >= p_repeticao_min
               ) as repetiu
          from public.passagens_de_atendimento p
         where p.organization_id = p_org
           and p.criado_em >= p_from and p.criado_em < p_to
           and exists (
             select 1 from public.messages m
              where m.organization_id = p.organization_id
                and m.conversation_id = p.conversation_id
                and m.direction = 'inbound'
                and m.body is not null
                and m.sent_at > p.criado_em
                and m.sent_at < p.criado_em + interval '24 hours'
           )
      ) r
  ),
  eficiencia as (
    select count(*) filter (where status = 'won')  as ganhos,
           count(*) filter (
             where status = 'lost'
               -- A transferência entre funis não é perda comercial (migration 0266).
               and coalesce(lost_reason, '') <> 'moved_to_another_pipeline'
           ) as perdidos
      from public.crm_leads
     where organization_id = p_org and status in ('won', 'lost')
       and closed_at >= p_from and closed_at < p_to
  )
  select jsonb_build_object(
    'escopo', jsonb_build_object(
      'demandas',            (select count(*) from demandas_j),
      'demandas_com_caso',   (select base from insistencia),
      'demandas_abertas',    (select n from demandas_abertas),
      'de', p_from, 'ate', p_to,
      'abandono_horas', p_abandono_horas,
      'repeticao_min',  p_repeticao_min,
      'espera_horas',   p_espera_horas,
      -- Marca a régua do denominador: quem comparar dois períodos precisa saber
      -- se foram medidos sobre casos ou sobre demandas.
      'denominador', 'demandas'
    ),
    'cliente', jsonb_build_object(
      'turnos_p50',        (select percentile_cont(0.5) within group (order by n) from turnos),
      'turnos_p90',        (select percentile_cont(0.9) within group (order by n) from turnos),
      'insistencia_media', (select media  from insistencia),
      'insistencia_max',   (select maximo from insistencia),
      'pedidos_de_humano', (select n from pedidos_humano),
      'descadastros',      (select n from descadastros),
      'abandonos',         (select abandonadas   from abandono),
      'conversas_com_fala_nossa', (select com_fala_nossa from abandono),
      'reperguntas',              (select repetidas            from repeticao),
      'perguntas_com_resposta',   (select com_resposta_no_meio from repeticao),
      'esperas_caladas',          (select caladas      from espera_calada),
      'esperas_medidas',          (select com_resposta from espera_calada),
      'espera_resposta_p90_s',    (select p90_s        from espera_calada),
      -- As duas chaves do laço da passagem (0294). Numerador e denominador
      -- SEPARADOS de propósito: a razão é calculada na borda, que é onde
      -- mora a regra de devolver `null` quando o denominador é zero.
      'repeticao_pos_passagem',   (select repetidas from repeticao_pos_passagem),
      'passagens_medidas',        (select medidas   from repeticao_pos_passagem)
    ),
    'empresa', jsonb_build_object(
      'intervencoes_por_demanda', (select avg(coalesce(h.intervencoes, 0))::float8
                                     from demandas_j d left join humano h on h.case_id = d.agent_case_id),
      'espera_humana_p50_s',      (select percentile_cont(0.5) within group (order by segundos) from espera_fila),
      'espera_humana_p90_s',      (select percentile_cont(0.9) within group (order by segundos) from espera_fila),
      'retrabalho',               (select n from retrabalho),
      'vetos',                    (select vetados  from vetos),
      'execucoes_medidas',        (select execucoes from vetos),
      'envios_por_ia',            (select por_ia                from envios),
      'envios_por_automacao',     (select por_automacao         from envios),
      'envios_por_integracao',    (select por_integracao        from envios),
      'envios_humano_no_sistema', (select por_humano_no_sistema from envios),
      'envios_humano_fora',       (select por_humano_fora       from envios),
      -- O invariante 4 vira NÚMERO na tela: demanda aberta sem próximo passo é
      -- vazamento, e vazamento invisível é o que a doutrina inteira combate.
      'demandas_sem_proximo_passo', (select n from sem_proximo_passo)
    ),
    'eficiencia', jsonb_build_object(
      'ganhos',   (select ganhos   from eficiencia),
      'perdidos', (select perdidos from eficiencia)
    )
  );
$$;
