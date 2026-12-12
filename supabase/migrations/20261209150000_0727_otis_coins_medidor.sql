-- 0727 — o medidor de Otis Coins: quanto cada chamada de IA cobra.
-- manifest: llm_calls.coins (preço fixo por operação), trigger que cobra uma vez por job+purpose (retry e correção não cobram de novo) e fn_uso_de_ia somando coins. Sem saldo e sem bloqueio.

alter table public.llm_calls add column if not exists coins numeric(16,4);

comment on column public.llm_calls.coins is
  'Otis Coins cobrados por esta chamada (preço fixo por operação, lib/otis/precos.ts). 0 = embutida em outra ação; NULL = anterior ao medidor ou falha do motor.';

create or replace function public.fn_llm_calls_uma_cobranca_por_job()
returns trigger
  language plpgsql
  set search_path to 'public', 'pg_temp'
as $$
begin
  if exists (select 1 from public.llm_calls c
              where c.job_id = new.job_id
                and c.organization_id = new.organization_id
                and c.purpose = new.purpose
                and c.coins > 0) then
    new.coins := 0;
  end if;
  return new;
end $$;

revoke execute on function public.fn_llm_calls_uma_cobranca_por_job() from public, anon;

drop trigger if exists trg_llm_calls_uma_cobranca_por_job on public.llm_calls;
create trigger trg_llm_calls_uma_cobranca_por_job
  before insert on public.llm_calls
  for each row when (new.coins > 0 and new.job_id is not null)
  execute function public.fn_llm_calls_uma_cobranca_por_job();

create or replace function public.fn_uso_de_ia(
  p_org uuid,
  p_desde timestamptz,
  p_ate timestamptz,
  p_agent_id uuid default null,
  p_purpose text default null
)
returns jsonb
  language sql
  stable
  security invoker
  set search_path to 'public', 'pg_temp'
as $$
  with chamadas as (
    select (c.created_at at time zone 'UTC')::date as dia,
           c.purpose,
           c.cost_cents,
           c.coins,
           c.input_tokens,
           c.output_tokens,
           c.cache_read_tokens,
           c.cache_write_tokens,
           c.latency_ms
      from public.llm_calls c
     where c.organization_id = p_org
       and c.created_at >= p_desde
       and c.created_at <= p_ate
       and (p_agent_id is null or c.agent_id = p_agent_id)
       and (p_purpose is null or c.purpose = p_purpose)
  ),
  jobs_de_turno as (
    select distinct c.job_id
      from public.llm_calls c
     where c.organization_id = p_org
       and c.created_at >= p_desde
       and c.created_at <= p_ate
       and c.purpose = 'agent_turn'
       and c.status = 'ok'
       and c.job_id is not null
       and (p_agent_id is null or c.agent_id = p_agent_id)
  ),
  turnos as (
    select (select count(*) from jobs_de_turno) as turnos,
           coalesce(sum(c.cost_cents), 0) as custo_dos_turnos_cents
      from public.llm_calls c
      join jobs_de_turno t on t.job_id = c.job_id
     where c.organization_id = p_org
       and c.created_at >= p_desde
       and c.created_at <= p_ate
  ),
  agregado as (
    select grouping(dia) as sem_dia,
           grouping(purpose) as sem_purpose,
           dia,
           purpose,
           count(*) as chamadas,
           coalesce(sum(cost_cents), 0) as custo_cents,
           coalesce(sum(coins), 0) as coins,
           coalesce(sum(input_tokens), 0) as input_tokens,
           coalesce(sum(output_tokens), 0) as output_tokens,
           coalesce(sum(cache_read_tokens), 0) as cache_read_tokens,
           coalesce(sum(cache_write_tokens), 0) as cache_write_tokens,
           coalesce(percentile_disc(0.5) within group (order by latency_ms) filter (where latency_ms > 0), 0) as p50_latency_ms,
           coalesce(percentile_disc(0.95) within group (order by latency_ms) filter (where latency_ms > 0), 0) as p95_latency_ms
      from chamadas
     group by grouping sets ((dia), (purpose), ())
  ),
  inbounds as (
    select (m.created_at at time zone 'UTC')::date as dia, count(*) as n
      from public.messages m
     where m.organization_id = p_org
       and m.direction = 'inbound'
       and m.created_at >= p_desde
       and m.created_at <= p_ate
     group by 1
  ),
  handoffs as (
    select (e.created_at at time zone 'UTC')::date as dia, count(*) as n
      from public.event_log e
     where e.organization_id = p_org
       and e.event_type = 'ai.handoff_triggered'
       and e.created_at >= p_desde
       and e.created_at <= p_ate
     group by 1
  )
  select jsonb_build_object(
    'totais', (select (to_jsonb(a) - 'sem_dia' - 'sem_purpose' - 'dia' - 'purpose') || to_jsonb(tr)
                 from agregado a, turnos tr where a.sem_dia = 1 and a.sem_purpose = 1),
    'dias', coalesce((select jsonb_agg(to_jsonb(a) - 'sem_dia' - 'sem_purpose' - 'purpose' order by a.dia)
                        from agregado a where a.sem_dia = 0), '[]'::jsonb),
    'purposes', coalesce((select jsonb_agg(to_jsonb(a) - 'sem_dia' - 'sem_purpose' - 'dia' order by a.purpose)
                            from agregado a where a.sem_dia = 1 and a.sem_purpose = 0), '[]'::jsonb),
    'inbounds', coalesce((select jsonb_object_agg(i.dia::text, i.n) from inbounds i), '{}'::jsonb),
    'handoffs', coalesce((select jsonb_object_agg(h.dia::text, h.n) from handoffs h), '{}'::jsonb)
  );
$$;

notify pgrst, 'reload schema';
