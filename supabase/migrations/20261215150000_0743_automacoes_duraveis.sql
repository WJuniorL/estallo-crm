-- manifest: **Regras passam a poder esperar.** A execução de uma regra vira um registro durável (cursor, estado, relógio, uma linha por passo), com fila reivindicável pelo servidor e uma execução viva por regra e contato; é a base para unificar o motor de Follow-up no motor de Regras.

-- ── A. a regra ────────────────────────────────────────────────────────────────
-- `condition_logic`: como as condições do SE se combinam (todas / qualquer uma).
-- `settings`: política da regra inteira (handoff, cancelar ao responder, somente interno).
-- `converted_from_flow_id`: de qual fluxo do motor antigo esta regra nasceu. Sem FK de
-- propósito — o motor antigo sai de cena e a coluna só serve para a conversão ser repetível.
alter table public.automation_rules
  add column if not exists condition_logic text not null default 'and',
  add column if not exists settings jsonb not null default '{}'::jsonb,
  add column if not exists converted_from_flow_id uuid;

alter table public.automation_rules
  drop constraint if exists automation_rules_condition_logic_check;
alter table public.automation_rules
  add constraint automation_rules_condition_logic_check check (condition_logic in ('and', 'or'));

create unique index if not exists uniq_automation_rules_converted_from_flow
  on public.automation_rules (organization_id, converted_from_flow_id)
  where converted_from_flow_id is not null;

comment on column public.automation_rules.condition_logic is
  'Como as condições do SE se combinam: and = todas, or = qualquer uma.';
comment on column public.automation_rules.settings is
  'Política da regra inteira: {handoff: pause|cancel|allow, cancel_on_reply: bool, internal_only: bool}. Vazio = padrão.';

-- ── B. a execução ─────────────────────────────────────────────────────────────
alter table public.automation_rule_runs
  add column if not exists contact_id uuid references public.contacts(id) on delete set null,
  add column if not exists lead_id uuid references public.crm_leads(id) on delete set null,
  add column if not exists conversation_id uuid references public.conversations(id) on delete set null,
  add column if not exists event_snapshot jsonb,
  add column if not exists actions_snapshot jsonb,
  add column if not exists cursor integer not null default 0,
  add column if not exists state jsonb not null default '{}'::jsonb,
  add column if not exists next_eval_at timestamptz,
  add column if not exists claimed_until timestamptz,
  add column if not exists attempts smallint not null default 0,
  add column if not exists holds_contact boolean not null default false,
  add column if not exists source text not null default 'event',
  add column if not exists mode text not null default 'production',
  add column if not exists parent_run_id uuid references public.automation_rule_runs(id) on delete set null,
  add column if not exists outcome text,
  add column if not exists cancel_reason text,
  add column if not exists service_boundary jsonb,
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists completed_at timestamptz;

-- Um bloco só (lição do #159): N blocos quebram o update.sh de um clone com vocabulário posterior.
alter table public.automation_rule_runs
  drop constraint if exists automation_rule_runs_status_check;
alter table public.automation_rule_runs
  add constraint automation_rule_runs_status_check check (status in (
    'success', 'partial', 'failed', 'adiado',
    'running', 'waiting', 'waiting_reply', 'paused', 'cancelled'
  ));

alter table public.automation_rule_runs
  drop constraint if exists automation_rule_runs_source_check;
alter table public.automation_rule_runs
  add constraint automation_rule_runs_source_check check (source in ('event', 'manual', 'automation', 'agent'));

alter table public.automation_rule_runs
  drop constraint if exists automation_rule_runs_mode_check;
alter table public.automation_rule_runs
  add constraint automation_rule_runs_mode_check check (mode in ('production', 'test'));

alter table public.automation_rule_runs
  drop constraint if exists automation_rule_runs_outcome_check;
alter table public.automation_rule_runs
  add constraint automation_rule_runs_outcome_check
  check (outcome is null or outcome in ('converted', 'replied', 'exhausted', 'opted_out', 'handoff', 'custom'));

-- Estado com relógio TEM next_eval_at; pausado e terminal NÃO — coerência no schema.
-- NOT VALID: linhas antigas (success/partial/failed/adiado) não têm relógio e não são reavaliadas.
alter table public.automation_rule_runs
  drop constraint if exists automation_rule_runs_relogio_check;
alter table public.automation_rule_runs
  add constraint automation_rule_runs_relogio_check check (
    (status in ('running', 'waiting', 'waiting_reply') and next_eval_at is not null)
    or status not in ('running', 'waiting', 'waiting_reply')
  );

comment on column public.automation_rule_runs.status is
  'success/partial/failed = terminais; adiado = esperando a janela de envio (motor antigo de uma passada); '
  'running = tem passo pronto para andar; waiting = espera de prazo; waiting_reply = espera a resposta do contato; '
  'paused = parada por uma pessoa (sem relógio); cancelled = encerrada sem concluir.';
comment on column public.automation_rule_runs.actions_snapshot is
  'As ações da regra no instante do disparo. Editar a regra não altera uma execução em andamento.';
comment on column public.automation_rule_runs.holds_contact is
  'A regra tem passo que espera: enquanto viva, esta execução é a única da regra para o contato.';

-- Uma execução viva por regra e contato, só para regra que espera: é a proteção contra
-- mandar a mesma cadência duas vezes à mesma pessoa. Regra de uma passada não entra.
create unique index if not exists uniq_automation_run_viva_por_contato
  on public.automation_rule_runs (organization_id, rule_id, contact_id)
  where holds_contact
    and contact_id is not null
    and mode = 'production'
    and status in ('running', 'waiting', 'waiting_reply', 'paused');

create index if not exists idx_automation_rule_runs_due
  on public.automation_rule_runs (next_eval_at)
  where status in ('running', 'waiting', 'waiting_reply');

create index if not exists idx_automation_rule_runs_contact
  on public.automation_rule_runs (organization_id, contact_id)
  where contact_id is not null;

-- ── C. um registro por passo ──────────────────────────────────────────────────
create table if not exists public.automation_run_steps (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  run_id uuid not null references public.automation_rule_runs(id) on delete cascade,
  position integer not null check (position >= 0),
  lap integer not null default 0 check (lap >= 0),
  action_type text not null,
  status text not null check (status in ('started', 'success', 'failed', 'skipped', 'postponed', 'waiting')),
  result jsonb not null default '{}'::jsonb,
  error text,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  unique (run_id, position, lap)
);

create index if not exists idx_automation_run_steps_org_run
  on public.automation_run_steps (organization_id, run_id);

alter table public.automation_run_steps enable row level security;

drop policy if exists "automation_run_steps_select" on public.automation_run_steps;
create policy "automation_run_steps_select" on public.automation_run_steps
  for select using (
    (organization_id in (select public.fn_user_org_ids()))
    or public.fn_is_platform_admin()
  );

-- Quem escreve execução e passo é o servidor (service_role). A pessoa só lê pela tela.
revoke insert, update, delete, truncate on public.automation_run_steps from anon, authenticated;
revoke insert, update, delete, truncate on public.automation_rule_runs from anon, authenticated;

-- ── D. a fila ─────────────────────────────────────────────────────────────────
-- Reivindica execuções vencidas com SKIP LOCKED, em rodízio entre organizações (uma empresa com
-- muita fila não segura as outras). Organização parada (suspensa, redigida, arquivada) não anda.
create or replace function public.fn_claim_due_automation_runs(p_limit int, p_lease_seconds int)
returns setof public.automation_rule_runs
language sql
security definer
set search_path = public
as $$
  with orgs as (
    select distinct r.organization_id
      from public.automation_rule_runs r
     where r.status in ('running', 'waiting', 'waiting_reply')
       and r.next_eval_at <= now()
       and exists (select 1 from public.organizations o
                    where o.id = r.organization_id and o.status = 'active')
  ),
  fila as (
    select f.id, f.next_eval_at, f.posicao_na_org
      from orgs
      cross join lateral (
        select d.id, d.next_eval_at,
               row_number() over (order by d.next_eval_at) as posicao_na_org
          from public.automation_rule_runs d
         where d.organization_id = orgs.organization_id
           and d.status in ('running', 'waiting', 'waiting_reply')
           and d.next_eval_at <= now()
           and (d.claimed_until is null or d.claimed_until < now())
         order by d.next_eval_at
         limit p_limit
      ) f
  ),
  escolhidos as (
    select id from fila order by posicao_na_org, next_eval_at limit p_limit
  ),
  travados as (
    select r.id
      from public.automation_rule_runs r
     where r.id in (select id from escolhidos)
       and (r.claimed_until is null or r.claimed_until < now())
     for update skip locked
  )
  update public.automation_rule_runs r
     set claimed_until = now() + make_interval(secs => p_lease_seconds),
         attempts = r.attempts + 1,
         updated_at = now()
   where r.id in (select id from travados)
  returning r.*;
$$;

revoke execute on function public.fn_claim_due_automation_runs(int, int) from public, anon, authenticated;
grant execute on function public.fn_claim_due_automation_runs(int, int) to service_role;

-- LGPD: anonimizar o contato apaga o que a execução guardou DELE — o evento que a disparou
-- (corpo da mensagem incluso), o estado (respostas) e o detalhe dos passos. A linha e o
-- desfecho ficam (é a prova de que a regra rodou); a execução ainda viva é cancelada.
create or replace function public.fn_redigir_automacoes_do_contato_anonimizado()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.automation_rule_runs r
     set event_snapshot = case when r.event_snapshot is null then null
                               else jsonb_set(jsonb_set(r.event_snapshot, '{payload}', '{}'::jsonb), '{metadata}', '{}'::jsonb) end,
         state = '{}'::jsonb,
         actions_result = coalesce((select jsonb_agg(e - 'detail' - 'error')
                                      from jsonb_array_elements(
                                             case when jsonb_typeof(r.actions_result) = 'array' then r.actions_result else '[]'::jsonb end) e), '[]'::jsonb),
         error = null,
         status = case when r.status in ('running', 'waiting', 'waiting_reply', 'paused') then 'cancelled' else r.status end,
         cancel_reason = case when r.status in ('running', 'waiting', 'waiting_reply', 'paused') then 'lgpd_anonimizado' else r.cancel_reason end,
         next_eval_at = case when r.status in ('running', 'waiting', 'waiting_reply', 'paused') then null else r.next_eval_at end,
         claimed_until = null,
         holds_contact = false,
         completed_at = coalesce(r.completed_at, now()),
         updated_at = now()
   where r.organization_id = new.organization_id
     and r.contact_id = new.id;
  return new;
end;
$$;

revoke execute on function public.fn_redigir_automacoes_do_contato_anonimizado() from public, anon, authenticated;
grant  execute on function public.fn_redigir_automacoes_do_contato_anonimizado() to service_role;

drop trigger if exists trg_redigir_automacoes_ao_anonimizar on public.contacts;
create trigger trg_redigir_automacoes_ao_anonimizar
  after update of is_anonymized on public.contacts
  for each row
  when (new.is_anonymized is true and old.is_anonymized is distinct from true)
  execute function public.fn_redigir_automacoes_do_contato_anonimizado();

notify pgrst, 'reload schema';
