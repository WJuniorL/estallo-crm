-- 0728 — o saldo de Otis Coins de cada organização.
-- manifest: otis_saldos e otis_movimentos, franquia no plano, débito por trigger em llm_calls, concessão na assinatura/troca de plano e virada mensal (fn_otis_virar_ciclos). Sem bloqueio: o saldo corre, ninguém é recusado.

alter table public.cobranca_planos
  add column if not exists franquia_coins integer check (franquia_coins >= 0);

comment on column public.cobranca_planos.franquia_coins is
  'Otis Coins incluídos por mês neste plano. NULL = o plano não usa coins (a empresa não ganha saldo).';

update public.cobranca_planos
   set franquia_coins = case nome when 'Essencial' then 2500 when 'Profissional' then 11500 else 30000 end
 where franquia_coins is null and nome in ('Essencial', 'Profissional', 'Escala');

create table if not exists public.otis_saldos (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  franquia_coins integer not null default 0 check (franquia_coins >= 0),
  recarga_coins integer not null default 0 check (recarga_coins >= 0),
  franquia_concedida integer not null default 0 check (franquia_concedida >= 0),
  ciclo_inicio timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.otis_saldos is
  'Saldo de Otis Coins (migration 0728): franquia do mês (zera na virada) e recarga (não expira); consome a franquia primeiro. SEM linha = organização isenta. Leitura: membros da org; escrita: só o banco e o service_role.';

alter table public.otis_saldos enable row level security;
drop policy if exists tenant_isolation_otis_saldos_select on public.otis_saldos;
create policy tenant_isolation_otis_saldos_select on public.otis_saldos
  for select to authenticated using (public.fn_role_at_least(organization_id, 'viewer'));
revoke all on public.otis_saldos from anon, authenticated;
grant select on public.otis_saldos to authenticated;
grant select, insert, update, delete on public.otis_saldos to service_role;

-- Só ENTRADAS e expurgos. O consumo já tem tabela: llm_calls.coins.
create table if not exists public.otis_movimentos (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  tipo text not null check (tipo in ('franquia', 'recarga', 'ajuste', 'estorno', 'expurgo_de_ciclo')),
  coins integer not null,
  chave_idem text not null,
  created_at timestamptz not null default now(),
  constraint otis_movimentos_idem unique (organization_id, chave_idem)
);

alter table public.otis_movimentos enable row level security;
drop policy if exists tenant_isolation_otis_movimentos_select on public.otis_movimentos;
create policy tenant_isolation_otis_movimentos_select on public.otis_movimentos
  for select to authenticated using (public.fn_role_at_least(organization_id, 'admin'));
revoke all on public.otis_movimentos from anon, authenticated;
grant select on public.otis_movimentos to authenticated;
grant select, insert, update, delete on public.otis_movimentos to service_role;

-- Débito: um insert em llm_calls, um débito. A cobrança dupla por retry já é
-- zerada antes, por trg_llm_calls_uma_cobranca_por_job (0727). O saldo para em 0.
create or replace function public.fn_otis_debitar()
returns trigger
  language plpgsql
  security definer
  set search_path to 'public', 'pg_temp'
as $$
begin
  update public.otis_saldos set
    franquia_coins = greatest(0, franquia_coins - new.coins::int),
    recarga_coins = greatest(0, recarga_coins - greatest(0, new.coins::int - franquia_coins)),
    updated_at = now()
   where organization_id = new.organization_id;
  return null;
end $$;

revoke execute on function public.fn_otis_debitar() from public, anon, authenticated;

drop trigger if exists trg_llm_calls_otis_debitar on public.llm_calls;
create trigger trg_llm_calls_otis_debitar
  after insert on public.llm_calls
  for each row when (new.coins > 0)
  execute function public.fn_otis_debitar();

-- Completa a franquia do ciclo até a do plano atual. Serve à assinatura nova, ao
-- upgrade (entra só a diferença) e à reassinatura. Downgrade não retira nada: a
-- franquia menor vale na virada.
create or replace function public.fn_otis_conceder_franquia(p_org uuid)
returns boolean
  language plpgsql
  security definer
  set search_path to 'public', 'pg_temp'
as $$
declare
  v_plano integer;
  v_atual public.otis_saldos;
begin
  select p.franquia_coins into v_plano
    from public.cobranca_assinaturas a
    join public.cobranca_planos p on p.id = a.plano_id
   where a.organization_id = p_org and a.estado <> 'cancelada';
  if v_plano is null then return false; end if;

  insert into public.otis_saldos (organization_id) values (p_org)
    on conflict (organization_id) do nothing;
  select * into v_atual from public.otis_saldos where organization_id = p_org for update;
  if v_plano <= v_atual.franquia_concedida then return false; end if;

  update public.otis_saldos set
    franquia_coins = franquia_coins + (v_plano - franquia_concedida),
    franquia_concedida = v_plano,
    updated_at = now()
   where organization_id = p_org;
  insert into public.otis_movimentos (organization_id, tipo, coins, chave_idem)
    values (p_org, 'franquia', v_plano - v_atual.franquia_concedida,
            'franquia:' || extract(epoch from v_atual.ciclo_inicio) || ':' || v_plano)
    on conflict (organization_id, chave_idem) do nothing;
  return true;
end $$;

revoke execute on function public.fn_otis_conceder_franquia(uuid) from public, anon, authenticated;
grant execute on function public.fn_otis_conceder_franquia(uuid) to service_role;

create or replace function public.fn_otis_assinatura_mudou()
returns trigger
  language plpgsql
  security definer
  set search_path to 'public', 'pg_temp'
as $$
begin
  if tg_op = 'DELETE' then
    -- Sem assinatura = isenta. ponytail: com recarga paga a linha fica; o PR da recarga decide o destino dela.
    delete from public.otis_saldos where organization_id = old.organization_id and recarga_coins = 0;
  else
    perform public.fn_otis_conceder_franquia(new.organization_id);
  end if;
  return null;
end $$;

revoke execute on function public.fn_otis_assinatura_mudou() from public, anon, authenticated;

drop trigger if exists trg_cobranca_assinaturas_otis on public.cobranca_assinaturas;
create trigger trg_cobranca_assinaturas_otis
  after insert or delete or update of plano_id, estado on public.cobranca_assinaturas
  for each row execute function public.fn_otis_assinatura_mudou();

-- A virada mensal: o que sobrou da franquia zera, a recarga fica. Chamada pelo
-- cron de cobrança. Também dá saldo a quem assinou antes de o plano ter franquia.
create or replace function public.fn_otis_virar_ciclos()
returns integer
  language plpgsql
  security definer
  set search_path to 'public', 'pg_temp'
as $$
declare
  s public.otis_saldos;
  v_inicio timestamptz;
  v_plano integer;
  v_org uuid;
  v_mudou integer := 0;
begin
  for s in
    select * from public.otis_saldos
     where ciclo_inicio + interval '1 month' <= now()
     for update skip locked
  loop
    v_inicio := s.ciclo_inicio;
    while v_inicio + interval '1 month' <= now() loop
      v_inicio := v_inicio + interval '1 month';
    end loop;
    select p.franquia_coins into v_plano
      from public.cobranca_assinaturas a
      join public.cobranca_planos p on p.id = a.plano_id
     where a.organization_id = s.organization_id and a.estado <> 'cancelada';
    v_plano := coalesce(v_plano, 0);

    update public.otis_saldos set
      franquia_coins = v_plano, franquia_concedida = v_plano, ciclo_inicio = v_inicio, updated_at = now()
     where organization_id = s.organization_id;
    if s.franquia_coins > 0 then
      insert into public.otis_movimentos (organization_id, tipo, coins, chave_idem)
        values (s.organization_id, 'expurgo_de_ciclo', -s.franquia_coins, 'expurgo:' || extract(epoch from v_inicio))
        on conflict (organization_id, chave_idem) do nothing;
    end if;
    if v_plano > 0 then
      insert into public.otis_movimentos (organization_id, tipo, coins, chave_idem)
        values (s.organization_id, 'franquia', v_plano, 'franquia:' || extract(epoch from v_inicio) || ':' || v_plano)
        on conflict (organization_id, chave_idem) do nothing;
    end if;
    v_mudou := v_mudou + 1;
  end loop;

  for v_org in
    select a.organization_id from public.cobranca_assinaturas a
     where not exists (select 1 from public.otis_saldos o where o.organization_id = a.organization_id)
  loop
    if public.fn_otis_conceder_franquia(v_org) then v_mudou := v_mudou + 1; end if;
  end loop;

  return v_mudou;
end $$;

revoke execute on function public.fn_otis_virar_ciclos() from public, anon, authenticated;
grant execute on function public.fn_otis_virar_ciclos() to service_role;

-- Quem já assina ganha o saldo agora. Idempotente: não concede duas vezes no ciclo.
select public.fn_otis_conceder_franquia(organization_id) from public.cobranca_assinaturas;

notify pgrst, 'reload schema';
