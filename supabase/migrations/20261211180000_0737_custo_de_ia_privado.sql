-- manifest: reserva à plataforma o custo monetário da IA, inclusive pela API do banco, mantendo os Otis Coins e a telemetria operacional da organização.

-- A RLS isola as linhas. As colunas que a sessão podia ler continuam com o
-- mesmo acesso, exceto pelo custo da plataforma. Guarda o conjunto ANTES de
-- revogar para nunca conceder leitura a uma coluna antes privada.
do $$
declare
  regra record;
  permitidas text;
begin
  for regra in select * from (values
    ('llm_calls', array['cost_cents']),
    ('ai_models', array['input_price_per_million_cents','output_price_per_million_cents']),
    ('ai_pricing', array['prompt_cents_per_million_tokens','completion_cents_per_million_tokens','embedding_cents_per_million_tokens']),
    ('ai_invocations', array['cost_cents']),
    ('ai_agent_runs', array['cost_cents']),
    ('ai_agent_versions', array['cost_budget_cents']),
    ('ai_budgets', array['monthly_limit_cents', 'current_month_consumed_cents']),
    ('jev_router_decisions', array['custo_jev_cents', 'custo_tradicional_cents', 'custo_incompleto'])
  ) as regras(tabela, privadas)
  loop
    select string_agg(quote_ident(a.attname), ', ' order by a.attnum) into permitidas
      from pg_catalog.pg_attribute a
     where a.attrelid = format('public.%I', regra.tabela)::regclass
       and a.attnum > 0 and not a.attisdropped
       and not (a.attname::text = any(regra.privadas))
       and has_column_privilege('authenticated', a.attrelid, a.attnum, 'SELECT');
    execute format('revoke select on public.%I from public, anon, authenticated', regra.tabela);
    execute format('revoke select (%s) on public.%I from public, anon, authenticated',
      (select string_agg(quote_ident(coluna), ', ') from unnest(regra.privadas) coluna), regra.tabela);
    if permitidas is not null then
      execute format('grant select (%s) on public.%I to authenticated', permitidas, regra.tabela);
    end if;
  end loop;
end $$;

-- O agregado inclui valores em dinheiro. A rota de uso resolve a organização
-- a partir da sessão e omite esses campos na resposta às empresas.
revoke execute on function public.fn_uso_de_ia(uuid, timestamptz, timestamptz, uuid, text)
  from public, anon, authenticated;
grant execute on function public.fn_uso_de_ia(uuid, timestamptz, timestamptz, uuid, text)
  to service_role;

-- O worker registra também o custo de cada turno na tabela de métricas.
drop policy if exists metrics_custo_da_plataforma on public.metrics;
create policy metrics_custo_da_plataforma on public.metrics as restrictive
  for select to authenticated using (name <> 'run_cost_cents' or (select public.fn_is_platform_admin()));

-- O teto resgatado pela 0159 já vive em ai_budgets. Remover só a cópia
-- antiga do JSON que os membros podem ler.
update public.organizations set settings = settings #- '{llm,monthly_budget_cents}'
 where settings #> '{llm,monthly_budget_cents}' is not null;

-- Os registros de orçamento trazem no metadata o teto anterior e o novo.
drop policy if exists audit_orcamento_da_plataforma on public.api_audit_log;
create policy audit_orcamento_da_plataforma on public.api_audit_log as restrictive
  for select to authenticated using (
    not (action in ('ai.budget_limit_changed', 'ai.budget_enforcement_armed', 'ai.budget_enforcement_disarmed')
      or (action in ('ai_agent.run_completed','ai_agent.run_failed') and metadata ? 'cost_cents')
      or (action = 'ai.handoff_triggered' and metadata ?| array['gasto_cents','teto_cents']))
    or (select public.fn_is_platform_admin())
  );


-- Os avisos históricos da Central guardavam o valor em dinheiro no corpo.
-- O título, a gravidade, o destino da ação e o estado do aviso são preservados.
update public.agent_inbox_items
   set body = regexp_replace(body, '(US\$|USD|R\$|\$)[[:space:]]*[0-9]+([.,][0-9]+)*', '—', 'gi')
 where organization_id is not null
   and (kind in ('budget_warning', 'budget_exceeded') or (kind = 'cobranca' and ref_kind = 'plano'))
   and body ~* '(US\$|USD|R\$|\$)[[:space:]]*[0-9]';

-- O handoff já tem um motivo legível e a telemetria privada guarda o custo.
update public.crm_lead_activities
   set metadata = metadata - 'gasto_cents' - 'teto_cents'
 where type = 'handoff_triggered' and metadata->>'reason' = 'orcamento_de_ia'
   and metadata ?| array['gasto_cents','teto_cents'];

update public.event_log
   set payload = (payload #- '{metadata,gasto_cents}') #- '{metadata,teto_cents}'
 where event_type = 'ai.handoff_triggered' and payload->>'reason' = 'orcamento_de_ia'
   and (payload->'metadata') ?| array['gasto_cents','teto_cents'];

update public.event_log set payload = payload - 'cost_cents'
 where event_type in ('ai_agent.run_completed','ai_agent.handoff_triggered','ai_agent.run_failed')
   and payload ? 'cost_cents';

notify pgrst, 'reload schema';
