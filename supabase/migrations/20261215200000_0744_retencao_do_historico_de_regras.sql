-- manifest: A retenção do histórico de automações alcança as execuções das Regras: dados detalhados somem no prazo curto da organização e a execução inteira no longo

alter table public.automation_rule_runs
  add column if not exists payload_expired_at timestamptz;

-- Dados detalhados (o que o cliente escreveu, o que cada passo devolveu) somem no
-- prazo curto da organização; a execução em si (quando, qual regra, como terminou)
-- fica até o prazo longo. O prazo é o MESMO `settings.automations.retention` que o
-- Follow-up já usa — uma política só para o histórico de automações.
create or replace function public.fn_expurgar_payloads_de_regras(
  p_retencao_dias integer default 30,
  p_limite integer default 1000
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_run record;
  v_changed integer := 0;
begin
  for v_run in
    select x.id, x.organization_id
      from public.automation_rule_runs x
      cross join lateral public.fn_followup_retention_policy(x.organization_id, p_retencao_dias, 180) policy
     where x.status in ('success', 'partial', 'failed', 'cancelled')
       and x.payload_expired_at is null
       and coalesce(x.completed_at, x.created_at) < now() - make_interval(days => policy.payload_days)
     order by coalesce(x.completed_at, x.created_at), x.id
     limit least(1000, greatest(1, coalesce(p_limite, 1000)))
     for update of x skip locked
  loop
    update public.automation_rule_runs r
       set event_snapshot = case when r.event_snapshot is null then null
                                 else jsonb_set(jsonb_set(r.event_snapshot, '{payload}', '{}'::jsonb), '{metadata}', '{}'::jsonb) end,
           state = '{}'::jsonb,
           actions_result = coalesce((select jsonb_agg(e - 'detail' - 'error')
                                        from jsonb_array_elements(
                                               case when jsonb_typeof(r.actions_result) = 'array' then r.actions_result else '[]'::jsonb end) e), '[]'::jsonb),
           error = null,
           payload_expired_at = now()
     where r.id = v_run.id and r.organization_id = v_run.organization_id;
    update public.automation_run_steps s
       set result = '{}'::jsonb, error = null
     where s.run_id = v_run.id and s.organization_id = v_run.organization_id;
    v_changed := v_changed + 1;
  end loop;
  return v_changed;
end;
$fn$;

revoke execute on function public.fn_expurgar_payloads_de_regras(integer, integer) from public, anon, authenticated;
grant  execute on function public.fn_expurgar_payloads_de_regras(integer, integer) to service_role;

-- A execução inteira (e seus passos, em cascata) sai no prazo longo. Só as que
-- terminaram: quem espera, pausou ou está rodando nunca é apagado por aqui.
create or replace function public.fn_expurgar_execucoes_de_regras(
  p_retencao_dias integer default 180,
  p_limite integer default 1000
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_removed integer;
begin
  with vencidas as (
    select x.id, x.organization_id
      from public.automation_rule_runs x
      cross join lateral public.fn_followup_retention_policy(x.organization_id, 30, p_retencao_dias) policy
     where x.status in ('success', 'partial', 'failed', 'cancelled')
       and coalesce(x.completed_at, x.created_at) < now() - make_interval(days => policy.metadata_days)
     order by coalesce(x.completed_at, x.created_at), x.id
     limit least(1000, greatest(1, coalesce(p_limite, 1000)))
     for update of x skip locked
  )
  delete from public.automation_rule_runs r using vencidas v
   where r.id = v.id and r.organization_id = v.organization_id;
  get diagnostics v_removed = row_count;
  return v_removed;
end;
$fn$;

revoke execute on function public.fn_expurgar_execucoes_de_regras(integer, integer) from public, anon, authenticated;
grant  execute on function public.fn_expurgar_execucoes_de_regras(integer, integer) to service_role;

notify pgrst, 'reload schema';
