-- manifest: **Presença global (online / ausente / offline) com histórico de sessões.** `attendant_availability` ganha `presence_status` (fonte da verdade da presença), `presence_reason`, `presence_changed_at` e `away_since`; `is_available` passa a ser o ESPELHO de `presence_status = 'online'`, mantido pelo gatilho `trg_presenca_sincroniza` nos dois sentidos (quem ainda grava `is_available` direto continua coerente). Tabela nova `presence_sessions` (um período online por linha, `away_seconds` acumula o tempo ausente sem abrir sessão nova), escrita só pelo gatilho `trg_presenca_registra_sessao`. Escritor único das transições: `fn_presenca_definir`; varredura de quem fechou o navegador: `fn_presenca_expirar` (sinal parado há mais de 5 min vira offline e fecha a sessão no horário do último sinal). `fn_channel_routing_claim` só exige o plantão quando `settings.routing.somente_online` não é `false`. `attendant_availability` entra na publicação `supabase_realtime`. Backfill: quem estava de plantão começa online, com sessão aberta. Idempotente; apêndice no `baseline.sql`.

-- ─── Colunas de presença ────────────────────────────────────────────────
alter table public.attendant_availability
  add column if not exists presence_status text not null default 'offline',
  add column if not exists presence_reason text,
  add column if not exists presence_changed_at timestamptz,
  add column if not exists away_since timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'attendant_availability_presence_status_check') then
    alter table public.attendant_availability
      add constraint attendant_availability_presence_status_check
      check (presence_status in ('online', 'ausente', 'offline'));
  end if;
end $$;

comment on column public.attendant_availability.presence_status is
  'Presença global do usuário na organização: online, ausente ou offline. is_available é o espelho de presence_status = online.';

-- ─── Sessões de presença ────────────────────────────────────────────────
create table if not exists public.presence_sessions (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id         uuid not null references auth.users(id) on delete cascade,
  started_at      timestamptz not null default now(),
  ended_at        timestamptz,
  ended_reason    text,
  away_seconds    integer not null default 0 check (away_seconds >= 0),
  check (ended_at is null or ended_at >= started_at)
);

comment on table public.presence_sessions is
  'Um período online por linha (de ficar online até ficar offline). O tempo ausente dentro do período soma em away_seconds. Escrita só pelo gatilho de attendant_availability.';

create unique index if not exists presence_sessions_uma_aberta_uk
  on public.presence_sessions (organization_id, user_id) where ended_at is null;
create index if not exists presence_sessions_org_inicio_idx
  on public.presence_sessions (organization_id, started_at desc);

alter table public.presence_sessions enable row level security;

drop policy if exists presence_sessions_select on public.presence_sessions;
create policy presence_sessions_select on public.presence_sessions
  for select using (
    public.fn_is_platform_admin()
    or organization_id in (select public.fn_user_org_ids())
  );

-- O ALTER DEFAULT PRIVILEGES do baseline dá GRANT ALL a anon/authenticated: só leitura,
-- e nem a service_role escreve — quem escreve é o gatilho (security definer).
revoke all on table public.presence_sessions from public, anon, authenticated, service_role;
grant select on table public.presence_sessions to authenticated, service_role;

-- ─── Gatilho BEFORE: presence_status ↔ is_available ─────────────────────
create or replace function public.fn_presenca_sincroniza()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.is_available and new.presence_status = 'offline' then
      new.presence_status := 'online';
      new.presence_reason := coalesce(new.presence_reason, 'plantao');
    end if;
    new.is_available := new.presence_status = 'online';
    new.presence_changed_at := now();
    new.away_since := case when new.presence_status = 'ausente' then now() end;
    return new;
  end if;

  if new.presence_status is distinct from old.presence_status then
    new.is_available := new.presence_status = 'online';
  elsif new.is_available is distinct from old.is_available then
    -- Escritor antigo (chave de plantão, seed): a presença acompanha.
    new.presence_status := case when new.is_available then 'online' else 'offline' end;
    new.presence_reason := 'plantao';
  end if;

  if new.presence_status is distinct from old.presence_status then
    new.presence_changed_at := now();
    new.away_since := case when new.presence_status = 'ausente' then now() end;
  end if;
  return new;
end;
$$;
revoke all on function public.fn_presenca_sincroniza() from public, anon, authenticated;

drop trigger if exists trg_presenca_sincroniza on public.attendant_availability;
create trigger trg_presenca_sincroniza
  before insert or update on public.attendant_availability
  for each row execute function public.fn_presenca_sincroniza();

-- ─── Gatilho AFTER: abre e fecha sessões ────────────────────────────────
create or replace function public.fn_presenca_registra_sessao()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_antes text;
  v_depois text;
  v_motivo text;
  v_fim timestamptz := now();
begin
  if tg_op = 'INSERT' then
    v_antes := 'offline';
    v_depois := new.presence_status;
  elsif tg_op = 'DELETE' then
    v_antes := old.presence_status;
    v_depois := 'offline';
    v_motivo := 'removido';
  else
    v_antes := old.presence_status;
    v_depois := new.presence_status;
    v_motivo := new.presence_reason;
    -- Expirou: a pessoa saiu no último sinal, não na hora da varredura.
    if new.presence_reason = 'expirou' then
      v_fim := coalesce(new.last_heartbeat_at, old.presence_changed_at, now());
    end if;
  end if;
  if v_antes = v_depois then
    return null;
  end if;

  if v_antes = 'offline' then
    insert into public.presence_sessions (organization_id, user_id, started_at)
    values (new.organization_id, new.user_id, now())
    on conflict (organization_id, user_id) where ended_at is null do nothing;
  elsif v_depois = 'offline' then
    update public.presence_sessions s
       set ended_at = greatest(s.started_at, v_fim),
           ended_reason = v_motivo,
           away_seconds = s.away_seconds + case
             when old.away_since is null then 0
             else greatest(0, floor(extract(epoch from (greatest(s.started_at, v_fim) - old.away_since))))::int
           end
     where s.organization_id = old.organization_id
       and s.user_id = old.user_id
       and s.ended_at is null;
  elsif v_antes = 'ausente' and v_depois = 'online' then
    update public.presence_sessions s
       set away_seconds = s.away_seconds
             + greatest(0, floor(extract(epoch from (now() - coalesce(old.away_since, now())))))::int
     where s.organization_id = new.organization_id
       and s.user_id = new.user_id
       and s.ended_at is null;
  end if;
  return null;
end;
$$;
revoke all on function public.fn_presenca_registra_sessao() from public, anon, authenticated;

drop trigger if exists trg_presenca_registra_sessao on public.attendant_availability;
create trigger trg_presenca_registra_sessao
  after insert or update or delete on public.attendant_availability
  for each row execute function public.fn_presenca_registra_sessao();

-- ─── Escritor único das transições ──────────────────────────────────────
-- Devolve {status, changed}. Regras:
--   entrada: só liga quem está offline e NÃO saiu de propósito (manual, gestor, plantão);
--   ausente: só a partir de online;
--   login/manual/logout/gestor: aplicam sempre.
create or replace function public.fn_presenca_definir(p_org uuid, p_user uuid, p_status text, p_reason text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  cur public.attendant_availability;
begin
  if p_status not in ('online', 'ausente', 'offline')
     or p_reason not in ('entrada', 'login', 'inatividade', 'manual', 'logout', 'gestor') then
    raise exception 'presenca_invalida' using errcode = '22023';
  end if;
  if auth.uid() is not null
     and not (p_user = auth.uid() and p_org in (select public.fn_user_org_ids()))
     and not public.fn_role_at_least(p_org, 'manager') then
    raise exception 'presenca_proibida' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.user_organizations
     where organization_id = p_org and user_id = p_user and revoked_at is null
       and role in ('agent', 'manager', 'admin')
  ) then
    raise exception 'presenca_sem_membro' using errcode = '42501';
  end if;

  insert into public.attendant_availability (organization_id, user_id)
  values (p_org, p_user)
  on conflict (organization_id, user_id) do nothing;

  select * into cur from public.attendant_availability
   where organization_id = p_org and user_id = p_user for update;

  if cur.presence_status = p_status
     or (p_reason = 'entrada' and (cur.presence_status <> 'offline'
                                   or cur.presence_reason in ('manual', 'gestor', 'plantao')))
     or (p_status = 'ausente' and cur.presence_status <> 'online') then
    return jsonb_build_object('status', cur.presence_status, 'changed', false);
  end if;

  -- is_available no SET para o gatilho de roteamento (update of is_available) acordar.
  update public.attendant_availability
     set presence_status = p_status,
         presence_reason = p_reason,
         is_available = (p_status = 'online'),
         updated_at = now()
   where organization_id = p_org and user_id = p_user;

  return jsonb_build_object('status', p_status, 'changed', true);
end;
$$;
revoke execute on function public.fn_presenca_definir(uuid, uuid, text, text) from public, anon;
grant execute on function public.fn_presenca_definir(uuid, uuid, text, text) to authenticated, service_role;

-- ─── Varredura: quem fechou o navegador vira offline ────────────────────
-- O mesmo prazo de PRESENCA_OFFLINE_SEGUNDOS em lib/atendimento/presenca.ts.
create or replace function public.fn_presenca_expirar()
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_n integer;
begin
  update public.attendant_availability
     set presence_status = 'offline',
         presence_reason = 'expirou',
         is_available = false,
         updated_at = now()
   where presence_status in ('online', 'ausente')
     and coalesce(last_heartbeat_at, presence_changed_at, updated_at) < now() - interval '5 minutes';
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke execute on function public.fn_presenca_expirar() from public, anon, authenticated;
grant execute on function public.fn_presenca_expirar() to service_role;

-- ─── Backfill (idempotente: só linhas que o sistema novo nunca tocou) ───
update public.attendant_availability
   set presence_status = 'online', presence_reason = 'plantao'
 where is_available and presence_status = 'offline' and presence_reason is null;

insert into public.presence_sessions (organization_id, user_id, started_at)
select a.organization_id, a.user_id, coalesce(a.presence_changed_at, now())
  from public.attendant_availability a
 where a.presence_status in ('online', 'ausente')
on conflict (organization_id, user_id) where ended_at is null do nothing;

-- ─── Distribuição: "Somente responsáveis online" ────────────────────────
create or replace function public.fn_channel_routing_claim(p_org uuid,p_conversation uuid,p_channel uuid,p_user uuid,p_schedule jsonb default null,p_reason text default 'routing')
returns text language plpgsql security definer set search_path=public as $$
declare c public.conversations; pre_contact uuid; member_id uuid; v_policy_id uuid; availability public.attendant_availability; current_load integer; v_somente_online boolean;
begin
 if p_reason not in('routing','handoff') then raise exception 'routing_reason_invalid' using errcode='22023';end if;
 select contact_id into pre_contact from public.conversations where organization_id=p_org and id=p_conversation;
 if not found then return 'conversation_changed';end if;
 perform public.fn_service_lock(p_org,pre_contact);
 perform pg_advisory_xact_lock(hashtextextended(p_org::text||':'||p_user::text,228));
 -- Task9: o trigger de status do canal toca conversas; ordem comum channel -> conversation.
 perform 1 from public.channel_sessions where organization_id=p_org and id=p_channel for share;
 if not found then return 'conversation_changed';end if;
 select * into c from public.conversations where organization_id=p_org and id=p_conversation for no key update;
 if not found or c.contact_id is distinct from pre_contact or c.channel_session_id is distinct from p_channel
  or c.status not in('open','pending','claimed','ai_handling') then return 'conversation_changed';end if;
 if c.assigned_to_user_id is not null then return 'already_assigned';end if;
 select id into member_id from public.user_organizations where organization_id=p_org and user_id=p_user
  and revoked_at is null and role in('agent','manager','admin') for share;
 if not found then return 'candidate_revoked';end if;
 select id into v_policy_id from public.channel_routing_policies where organization_id=p_org and channel_session_id=p_channel;
 if found and not exists(select 1 from public.channel_routing_responsibles r where r.organization_id=p_org and r.policy_id=v_policy_id and r.user_id=p_user)
 then return 'candidate_not_allowed';end if;
 -- Presença: "Somente responsáveis online" (padrão ligado) exige o plantão; desligada, só capacidade e jornada.
 select coalesce((o.settings->'routing'->>'somente_online')::boolean, true) into v_somente_online
   from public.organizations o where o.id=p_org;
 v_somente_online := coalesce(v_somente_online, true);
 select * into availability from public.attendant_availability where organization_id=p_org and user_id=p_user for share;
 if not found then
  if v_somente_online then return 'capacity_changed';end if;
  availability.capacity := 5; availability.schedule := '{}'::jsonb;
 end if;
 if (v_somente_online and not availability.is_available) or (p_schedule is not null and availability.schedule is distinct from p_schedule)
 then return 'capacity_changed';end if;
 select count(*) into current_load from public.conversations where organization_id=p_org and assigned_to_user_id=p_user and status in('open','pending','claimed','ai_handling');
 if current_load>=availability.capacity then return 'capacity_changed';end if;
 perform public.fn_conversation_assign(p_org,p_conversation,p_user,p_reason,null,true);
 return 'assigned';
end;
$$;
revoke all on function public.fn_channel_routing_claim(uuid,uuid,uuid,uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.fn_channel_routing_claim(uuid,uuid,uuid,uuid,jsonb,text) to service_role;

-- ─── Realtime: a presença da equipe chega a todos os módulos ────────────
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = 'attendant_availability'
     ) then
    execute 'alter publication supabase_realtime add table public.attendant_availability';
  end if;
end $$;
