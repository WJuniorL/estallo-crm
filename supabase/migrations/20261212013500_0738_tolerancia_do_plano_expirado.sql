-- manifest: aplica cinco dias corridos para renovação e protege as escritas diretas da empresa sem retirar a leitura dos dados.

create or replace function public.fn_cobranca_fim_da_tolerancia(p_assinatura public.cobranca_assinaturas)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select (case p_assinatura.estado
    when 'em_atraso' then p_assinatura.vencida_desde
    when 'cancelada' then coalesce(p_assinatura.proximo_vencimento, p_assinatura.vencida_desde)
    when 'trial' then p_assinatura.trial_ate
  end) + interval '120 hours'
$$;

revoke execute on function public.fn_cobranca_fim_da_tolerancia(public.cobranca_assinaturas) from public, anon, authenticated;
grant execute on function public.fn_cobranca_fim_da_tolerancia(public.cobranca_assinaturas) to service_role;

create or replace function public.fn_org_operante(p_org uuid)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (
    select 1
      from public.organizations o
      left join public.cobranca_assinaturas a on a.organization_id = o.id
     where o.id = p_org
       and o.status = 'active'
       and coalesce(public.fn_cobranca_fim_da_tolerancia(a) > now(), true)
  );
$$;

revoke execute on function public.fn_org_operante(uuid) from public, anon, authenticated;
grant execute on function public.fn_org_operante(uuid) to service_role;

create or replace function public.fn_cobranca_suspender_se_devendo(p_org uuid, p_motivo text)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform 1
    from public.cobranca_assinaturas a
   where a.organization_id = p_org
     and public.fn_cobranca_fim_da_tolerancia(a) <= now()
   for update;
  if not found then
    return jsonb_build_object('changed', false, 'motivo', 'nao_deve');
  end if;
  return public.fn_suspender_organizacao(p_org, 'cobranca', p_motivo, null);
end;
$$;

revoke execute on function public.fn_cobranca_suspender_se_devendo(uuid, text) from public, anon, authenticated;
grant execute on function public.fn_cobranca_suspender_se_devendo(uuid, text) to service_role;

-- A escrita direta pela REST e as RPCs invoker continuam sujeitas à RLS.
-- Para não revelar o estado da assinatura de outra empresa, a função também
-- verifica o vínculo do usuário antes de informar se uma escrita é permitida.
create or replace function public.fn_plano_permite_escrita(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (
    p_org in (select * from public.fn_user_org_ids()) or public.fn_is_platform_admin()
  ) and not exists (
    select 1
      from public.cobranca_assinaturas a
     where a.organization_id = p_org
       and public.fn_cobranca_fim_da_tolerancia(a) <= now()
  )
$$;

revoke execute on function public.fn_plano_permite_escrita(uuid) from public, anon;
grant execute on function public.fn_plano_permite_escrita(uuid) to authenticated;

-- RPCs SECURITY DEFINER podem gravar sem passar pela RLS da sessão.
-- O papel da conexão permite distinguir essas chamadas das rotinas de serviço.
create or replace function public.fn_plano_bloquear_escrita_indireta()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  org_anterior uuid;
  org_nova uuid;
begin
  if current_user <> 'authenticated' and current_setting('role', true) = 'authenticated' then
    if tg_op <> 'INSERT' then org_anterior := (to_jsonb(old)->>tg_argv[0])::uuid; end if;
    if tg_op <> 'DELETE' then org_nova := (to_jsonb(new)->>tg_argv[0])::uuid; end if;
    if exists (
      select 1 from public.cobranca_assinaturas a
       where a.organization_id in (org_anterior, org_nova)
         and public.fn_cobranca_fim_da_tolerancia(a) <= now()
    ) then
      raise exception 'plano_expirado' using errcode = '42501';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end
$$;
revoke execute on function public.fn_plano_bloquear_escrita_indireta() from public, anon, authenticated;

do $$
declare
  tabela record;
  regra text;
begin
  for tabela in
    select c.relname, case when c.relname = 'organizations' then 'id' else 'organization_id' end as org,
           array(
             select distinct p.polcmd::text
               from pg_catalog.pg_policy p
              where p.polrelid = c.oid and p.polpermissive
                and exists (
                  select 1 from unnest(p.polroles) as papel(oid)
                   where case when papel.oid = 0 then true
                              else pg_has_role('authenticated', papel.oid, 'USAGE') end
                )
           ) as comandos_permitidos
      from pg_catalog.pg_class c
      join pg_catalog.pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public'
       and c.relkind in ('r', 'p')
       and c.relrowsecurity
       and exists (
         select 1 from pg_catalog.pg_attribute a
          where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
            and a.atttypid = 'uuid'::regtype
            and a.attname = case when c.relname = 'organizations' then 'id' else 'organization_id' end
       )
  loop
    regra := format('(%I is null or public.fn_plano_permite_escrita(%I))', tabela.org, tabela.org);
    execute format('drop policy if exists plano_expirado_insert on public.%I', tabela.relname);
    execute format('drop policy if exists plano_expirado_update on public.%I', tabela.relname);
    execute format('drop policy if exists plano_expirado_delete on public.%I', tabela.relname);
    -- Só restringe operações já abertas pela RLS. Tabelas que só o serviço
    -- ou uma RPC protegida pode gravar continuam sem políticas de escrita.
    if tabela.comandos_permitidos && array['a', '*'] then
      execute format('create policy plano_expirado_insert on public.%I as restrictive for insert to authenticated with check (%s)', tabela.relname, regra);
    end if;
    if tabela.comandos_permitidos && array['w', '*'] then
      execute format('create policy plano_expirado_update on public.%I as restrictive for update to authenticated using (%s) with check (%s)', tabela.relname, regra, regra);
    end if;
    if tabela.comandos_permitidos && array['d', '*'] then
      execute format('create policy plano_expirado_delete on public.%I as restrictive for delete to authenticated using (%s)', tabela.relname, regra);
    end if;
    execute format('drop trigger if exists trg_plano_expirado_escrita_indireta on public.%I', tabela.relname);
    execute format(
      'create trigger trg_plano_expirado_escrita_indireta before insert or update or delete on public.%I for each row execute function public.fn_plano_bloquear_escrita_indireta(%L)',
      tabela.relname, tabela.org
    );
  end loop;

  if to_regclass('storage.objects') is not null then
    regra := $regra$case
      when split_part(name, '/', 1) ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      then public.fn_plano_permite_escrita(split_part(name, '/', 1)::uuid)
      else true
    end$regra$;
    execute 'drop policy if exists plano_expirado_insert on storage.objects';
    execute 'drop policy if exists plano_expirado_update on storage.objects';
    execute 'drop policy if exists plano_expirado_delete on storage.objects';
    execute format('create policy plano_expirado_insert on storage.objects as restrictive for insert to authenticated with check (%s)', regra);
    execute format('create policy plano_expirado_update on storage.objects as restrictive for update to authenticated using (%s) with check (%s)', regra, regra);
    execute format('create policy plano_expirado_delete on storage.objects as restrictive for delete to authenticated using (%s)', regra);
  end if;
end $$;
