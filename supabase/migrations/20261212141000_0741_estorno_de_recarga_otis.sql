-- manifest: reserva e retira o saldo do pacote por ordem de compra e registra estornos idempotentes da Stripe.

create table if not exists public.otis_recarga_estornos (
  movimento_id uuid primary key references public.otis_movimentos(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  tentativa uuid not null default gen_random_uuid(),
  estado text not null check (estado in ('reservado', 'confirmado', 'cancelado')),
  usados integer not null check (usados >= 0),
  retirados integer not null check (retirados >= 0),
  stripe_ref text,
  updated_at timestamptz not null default now()
);
alter table public.otis_recarga_estornos enable row level security;
revoke all on public.otis_recarga_estornos from public, anon, authenticated;
grant select, insert, update, delete on public.otis_recarga_estornos to service_role;

-- O débito existente já consome a franquia primeiro. O saldo de recarga é
-- distribuído dos pacotes mais novos aos mais antigos, o inverso do consumo.
create or replace function public.fn_otis_recargas_para_estorno(p_org uuid)
returns table (
  id uuid, sessao_id text, coins integer, valor_cents integer,
  usados integer, restantes integer, estado text, criada_em timestamptz
)
language sql stable security definer set search_path = ''
as $$
  with saldo as (
    select coalesce(
      (select s.recarga_coins from public.otis_saldos s where s.organization_id = p_org),
      (select -sum(m.coins) from public.otis_movimentos m where m.organization_id = p_org
        and (m.chave_idem like 'recarga\_guardada:%' or m.chave_idem like 'recarga\_devolvida:%')),
      0
    ) as disponivel
  ),
  compras as (
    select m.id, substr(m.chave_idem, 9) as sessao, m.coins, m.valor_cents, m.created_at,
           e.estado, e.usados, e.retirados,
           coalesce(sum(m.coins) filter (where e.estado is null or e.estado = 'cancelado')
             over (order by m.created_at desc, m.id desc rows between unbounded preceding and 1 preceding), 0) as coins_mais_novos
      from public.otis_movimentos m
      left join public.otis_recarga_estornos e on e.movimento_id = m.id and e.organization_id = p_org
     where m.organization_id = p_org and m.tipo = 'recarga' and left(m.chave_idem, 11) = 'recarga:cs_'
  ),
  calculado as (
    select c.*, greatest(0, least(c.coins, s.disponivel - c.coins_mais_novos))::integer as livre
      from compras c cross join saldo s
  )
  select c.id, c.sessao, c.coins, c.valor_cents,
         case when c.estado in ('reservado', 'confirmado') then c.usados else c.coins - c.livre end,
         case when c.estado in ('reservado', 'confirmado') then c.retirados else c.livre end,
         coalesce(c.estado, 'disponivel'), c.created_at
    from calculado c
$$;
revoke execute on function public.fn_otis_recargas_para_estorno(uuid) from public, anon, authenticated;
grant execute on function public.fn_otis_recargas_para_estorno(uuid) to service_role;

create or replace function public.fn_otis_estorno_da_recarga(
  p_org uuid, p_movimento uuid, p_operacao text, p_stripe_ref text default null, p_tentativa uuid default null
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_recarga record;
  v_atual public.otis_recarga_estornos;
  v_delta integer;
  v_tipo text;
  v_saldo_ativo boolean;
begin
  if p_operacao is null or p_operacao not in ('reservar', 'confirmar', 'cancelar') then raise exception 'operacao_de_estorno_invalida'; end if;
  if p_operacao = 'confirmar' and (p_stripe_ref is null or left(p_stripe_ref, 3) <> 're_') then
    raise exception 'referencia_de_estorno_invalida';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('otis:estorno:' || p_org::text, 0));
  perform 1 from public.otis_saldos where organization_id = p_org for update;
  v_saldo_ativo := found;
  select * into v_recarga from public.fn_otis_recargas_para_estorno(p_org) r where r.id = p_movimento;
  if not found then return jsonb_build_object('estado', 'ausente'); end if;
  select * into v_atual from public.otis_recarga_estornos where movimento_id = p_movimento and organization_id = p_org;
  if v_atual.estado = 'confirmado' then
    return jsonb_build_object('estado', 'confirmado', 'mudou', false, 'usados', v_atual.usados);
  end if;

  if p_operacao = 'cancelar' then
    if v_atual.estado is distinct from 'reservado' or v_atual.tentativa is distinct from p_tentativa then
      return jsonb_build_object('estado', 'ignorado');
    end if;
    v_delta := v_atual.retirados;
    v_tipo := 'cancelado';
  elsif v_atual.estado = 'reservado' then
    if p_operacao = 'reservar' then
      return jsonb_build_object('estado', 'reservado', 'tentativa', v_atual.tentativa, 'usados', v_atual.usados, 'mudou', false);
    end if;
    v_tipo := 'confirmado';
  else
    if p_operacao = 'reservar' and v_recarga.usados > 20 then
      return jsonb_build_object('estado', 'uso_excedido', 'usados', v_recarga.usados);
    end if;
    insert into public.otis_recarga_estornos (movimento_id, organization_id, estado, usados, retirados)
      values (p_movimento, p_org, 'reservado', v_recarga.usados, v_recarga.restantes)
      on conflict (movimento_id) do update set estado = excluded.estado, tentativa = gen_random_uuid(),
        usados = excluded.usados, retirados = excluded.retirados, stripe_ref = null
      returning * into v_atual;
    v_delta := -v_atual.retirados;
    v_tipo := case when p_operacao = 'confirmar' then 'confirmado' else 'reservado' end;
  end if;

  if v_delta <> 0 then
    if v_saldo_ativo then
      update public.otis_saldos set recarga_coins = recarga_coins + v_delta, updated_at = now()
       where organization_id = p_org;
    else
      insert into public.otis_movimentos (organization_id, tipo, coins, chave_idem)
        values (p_org, 'ajuste', -v_delta,
          case when v_delta < 0 then 'recarga_devolvida:' else 'recarga_guardada:' end
            || 'estorno:' || v_atual.tentativa::text);
    end if;
  end if;

  update public.otis_recarga_estornos set estado = v_tipo, stripe_ref = p_stripe_ref, updated_at = now()
   where movimento_id = p_movimento and organization_id = p_org;
  if v_tipo = 'confirmado' then
    insert into public.otis_movimentos (organization_id, tipo, coins, chave_idem)
      values (p_org, 'estorno', -v_atual.retirados, 'estorno:' || p_movimento::text)
      on conflict (organization_id, chave_idem) do nothing;
    if v_atual.usados > 20 then
      insert into public.agent_inbox_items (organization_id, kind, severity, title, body, ref_kind, ref_id)
        values (null, 'cobranca', 'warn', 'Estorno de recarga acima do limite de uso',
          pg_catalog.format('O estorno foi confirmado pela Stripe após o uso de %s coins do pacote. O saldo restante foi retirado.', v_atual.usados),
          'otis_recarga', p_movimento);
    end if;
  end if;
  return jsonb_build_object('estado', v_tipo, 'tentativa', v_atual.tentativa, 'mudou', true,
    'usados', v_atual.usados, 'retirados', v_atual.retirados);
end $$;
revoke execute on function public.fn_otis_estorno_da_recarga(uuid, uuid, text, text, uuid) from public, anon, authenticated;
grant execute on function public.fn_otis_estorno_da_recarga(uuid, uuid, text, text, uuid) to service_role;
