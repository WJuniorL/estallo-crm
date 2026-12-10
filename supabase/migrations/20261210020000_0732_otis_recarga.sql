-- 0732 — a recarga de Otis Coins.
-- manifest: fn_otis_creditar_recarga (idempotente pela sessão de pagamento), otis_recarga_checkouts (o link de pagamento em aberto, só do servidor) e recarga paga que não some quando a assinatura é apagada: fica guardada em otis_movimentos e volta ao saldo quando a empresa assina de novo.

-- O link de pagamento em aberto, um por organização. Tabela própria, e não
-- colunas em otis_saldos: o saldo é lido por qualquer membro, o link não.
create table if not exists public.otis_recarga_checkouts (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  pacote text,
  url text,
  sessao_id text,
  expira_em timestamptz not null
);

comment on table public.otis_recarga_checkouts is
  'Link de recarga em aberto (migration 0732). url nula com expira_em no futuro = reserva de quem está gerando o link. Só o service_role.';

alter table public.otis_recarga_checkouts enable row level security;
revoke all on public.otis_recarga_checkouts from anon, authenticated;
grant select, insert, update, delete on public.otis_recarga_checkouts to service_role;

-- O crédito pago. A chave é a sessão de pagamento: dois avisos, uma entrada.
-- Subir o saldo já dispara a retomada (0731) e fecha os avisos (0729).
-- Organização sem saldo no momento (a assinatura foi apagada entre o pagamento e
-- a confirmação) tem o valor guardado, nunca perdido.
create or replace function public.fn_otis_creditar_recarga(p_org uuid, p_sessao text, p_coins integer)
returns boolean
  language plpgsql
  security definer
  set search_path to 'public', 'pg_temp'
as $$
begin
  if p_coins is null or p_coins <= 0 then raise exception 'otis: recarga sem coins'; end if;
  insert into public.otis_movimentos (organization_id, tipo, coins, chave_idem)
    values (p_org, 'recarga', p_coins, 'recarga:' || p_sessao)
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

revoke execute on function public.fn_otis_creditar_recarga(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.fn_otis_creditar_recarga(uuid, text, integer) to service_role;

-- Corpo da 0728 mais a devolução da recarga guardada.
create or replace function public.fn_otis_conceder_franquia(p_org uuid)
returns boolean
  language plpgsql
  security definer
  set search_path to 'public', 'pg_temp'
as $$
declare
  v_plano integer;
  v_atual public.otis_saldos;
  v_guardada integer;
begin
  select p.franquia_coins into v_plano
    from public.cobranca_assinaturas a
    join public.cobranca_planos p on p.id = a.plano_id
   where a.organization_id = p_org and a.estado <> 'cancelada';
  if v_plano is null then return false; end if;

  insert into public.otis_saldos (organization_id) values (p_org)
    on conflict (organization_id) do nothing;
  select * into v_atual from public.otis_saldos where organization_id = p_org for update;

  select -coalesce(sum(coins), 0) into v_guardada from public.otis_movimentos
   where organization_id = p_org
     and (chave_idem like 'recarga\_guardada:%' or chave_idem like 'recarga\_devolvida:%');
  if v_guardada > 0 then
    insert into public.otis_movimentos (organization_id, tipo, coins, chave_idem)
      values (p_org, 'ajuste', v_guardada, 'recarga_devolvida:' || gen_random_uuid());
    update public.otis_saldos set recarga_coins = recarga_coins + v_guardada, updated_at = now()
     where organization_id = p_org;
  end if;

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

-- Sem assinatura = isenta, com ou sem recarga: a linha do saldo sai sempre e o
-- que foi pago fica guardado. Manter a linha faria a empresa isenta ser barrada
-- quando a recarga acabasse.
create or replace function public.fn_otis_assinatura_mudou()
returns trigger
  language plpgsql
  security definer
  set search_path to 'public', 'pg_temp'
as $$
declare
  v_recarga integer;
begin
  if tg_op = 'DELETE' then
    delete from public.otis_saldos where organization_id = old.organization_id
      returning recarga_coins into v_recarga;
    -- Apagando a organização inteira não há onde guardar.
    if v_recarga > 0 and exists (select 1 from public.organizations where id = old.organization_id) then
      insert into public.otis_movimentos (organization_id, tipo, coins, chave_idem)
        values (old.organization_id, 'ajuste', -v_recarga, 'recarga_guardada:' || gen_random_uuid());
    end if;
  else
    perform public.fn_otis_conceder_franquia(new.organization_id);
  end if;
  return null;
end $$;

revoke execute on function public.fn_otis_assinatura_mudou() from public, anon, authenticated;

notify pgrst, 'reload schema';
