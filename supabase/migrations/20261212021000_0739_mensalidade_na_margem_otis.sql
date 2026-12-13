-- manifest: soma o equivalente mensal dos planos ativos de produção à visão de margem da plataforma.

create or replace function public.fn_admin_otis_uso(p_desde timestamptz, p_incluir_mensalidade boolean)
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
  recargas_sem_valor bigint,
  mensalidade_brl_cents bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  with uso as (
    select * from public.fn_admin_otis_uso(p_desde)
  ),
  mensalidades as (
    select a.organization_id,
           round(p.preco_cents::numeric / case p.intervalo
             when 'semestre' then 6
             when 'ano' then 12
             else 1
           end)::bigint as mensalidade_brl_cents
      from public.cobranca_assinaturas a
      join public.cobranca_planos p on p.id = a.plano_id
     where p_incluir_mensalidade and a.estado = 'ativa'
       and a.modo = 'producao' and a.provedor_assinatura_id is not null
  )
  select coalesce(u.organization_id, m.organization_id),
         coalesce(u.coins_consumidos, 0), coalesce(u.coins_assistente, 0),
         coalesce(u.chamadas, 0), coalesce(u.chamadas_sem_custo, 0),
         coalesce(u.custo_cents, 0), coalesce(u.custo_assistente_cents, 0),
         coalesce(u.coins_vendidos, 0), coalesce(u.recargas_cents, 0), coalesce(u.recargas_sem_valor, 0),
         coalesce(m.mensalidade_brl_cents, 0)
    from uso u
    full join mensalidades m on m.organization_id = u.organization_id
$$;

revoke execute on function public.fn_admin_otis_uso(timestamptz, boolean) from public, anon, authenticated;
grant execute on function public.fn_admin_otis_uso(timestamptz, boolean) to service_role;
