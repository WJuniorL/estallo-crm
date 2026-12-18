-- manifest: fn_otis_conceder_franquia: enquanto a assinatura está em teste grátis, a franquia de Otis Coins concedida é no máximo 2.000, qualquer que seja o plano escolhido; ao virar ativa o gatilho concede o resto
-- Corpo da 0733 (devolução da recarga guardada) com UMA mudança: v_plano = least(franquia, 2000)
-- quando a.estado = 'trial'. Quem já recebeu mais do que isso não perde nada (o corpo só concede
-- quando o plano é maior que o já concedido). Trial -> ativa dispara o gatilho (update of estado)
-- e concede a diferença.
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
  select case when a.estado = 'trial' then least(p.franquia_coins, 2000) else p.franquia_coins end into v_plano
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
