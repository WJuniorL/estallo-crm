-- manifest: **Os roteiros de atendimento ganham tabelas próprias e saem do motor de Follow-up.** `service_scripts` (o roteiro e seu rascunho), `service_script_versions` (o que foi publicado), `service_script_runs` (a execução, uma viva por contato) e `service_script_events` (a trilha, sem o valor respondido). O roteiro é uma lista de passos, não um grafo. Copia roteiros, versões, execuções e trilha com os mesmos ids, reaponta `ai_router_members.flow_pointer_id` e reescreve os gatilhos de LGPD, humano/opt-out e prazo.

-- ── A. as tabelas ─────────────────────────────────────────────────────────────
create table if not exists public.service_scripts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  status text not null default 'draft' check (status in ('draft', 'active', 'disabled')),
  active_version_id uuid,
  draft jsonb not null default '{"passos": [], "max_tentativas_pergunta": 3}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, name),
  unique (organization_id, id),
  -- ativo sem versão publicada seria um roteiro que não responde a nada
  check (status <> 'active' or active_version_id is not null)
);

create table if not exists public.service_script_versions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  script_id uuid not null references public.service_scripts(id) on delete cascade,
  definition jsonb not null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_service_script_versions_script
  on public.service_script_versions (organization_id, script_id, created_at desc);

do $$ begin
  alter table public.service_scripts
    add constraint service_scripts_versao_ativa_fk
    foreign key (active_version_id) references public.service_script_versions(id) on delete set null (active_version_id);
exception when duplicate_object then null; end $$;

create table if not exists public.service_script_runs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  script_id uuid not null references public.service_scripts(id) on delete cascade,
  version_id uuid not null references public.service_script_versions(id),
  contact_id uuid not null references public.contacts(id) on delete cascade,
  conversation_id uuid references public.conversations(id) on delete set null,
  status text not null default 'collecting' check (status in ('collecting', 'completed', 'cancelled')),
  outcome text check (outcome in ('converted', 'replied', 'exhausted', 'opted_out', 'handoff')),
  cancel_reason text,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  updated_at timestamptz not null default now()
);

-- Um roteiro vivo por contato: o agente conduz UMA coleta por vez.
create unique index if not exists idx_service_script_runs_um_vivo
  on public.service_script_runs (organization_id, contact_id)
  where status = 'collecting';

create index if not exists idx_service_script_runs_contato
  on public.service_script_runs (organization_id, contact_id, started_at desc);

create index if not exists idx_service_script_runs_roteiro
  on public.service_script_runs (organization_id, script_id, status);

create table if not exists public.service_script_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  run_id uuid not null references public.service_script_runs(id) on delete cascade,
  step_id text,
  event_type text not null check (event_type in (
    'roteiro_iniciado', 'roteiro_mensagem', 'roteiro_resposta', 'roteiro_fora_do_fluxo',
    'roteiro_tentativa', 'roteiro_pergunta_feita', 'roteiro_concluido', 'roteiro_encadeou',
    'roteiro_cancelado', 'roteiro_expirado'
  )),
  payload jsonb not null default '{}'::jsonb,
  idempotency_key text,
  created_at timestamptz not null default now()
);

create unique index if not exists idx_service_script_events_idem
  on public.service_script_events (run_id, idempotency_key)
  where idempotency_key is not null;

create index if not exists idx_service_script_events_run
  on public.service_script_events (organization_id, run_id, created_at);

-- ── B. RLS: ler é de qualquer membro; escrever o roteiro é de `manager`. A execução
-- e a trilha são escritas pelo motor (sem policy de escrita para quem entra pela REST).
alter table public.service_scripts enable row level security;
alter table public.service_script_versions enable row level security;
alter table public.service_script_runs enable row level security;
alter table public.service_script_events enable row level security;

drop policy if exists service_scripts_select on public.service_scripts;
create policy service_scripts_select on public.service_scripts
  for select using (organization_id in (select public.fn_user_org_ids()));
drop policy if exists service_scripts_insert on public.service_scripts;
create policy service_scripts_insert on public.service_scripts
  for insert with check (organization_id in (select public.fn_user_org_ids())
                         and public.fn_role_at_least(organization_id, 'manager'));
drop policy if exists service_scripts_update on public.service_scripts;
create policy service_scripts_update on public.service_scripts
  for update using (organization_id in (select public.fn_user_org_ids())
                    and public.fn_role_at_least(organization_id, 'manager'))
  with check (organization_id in (select public.fn_user_org_ids())
              and public.fn_role_at_least(organization_id, 'manager'));
drop policy if exists service_scripts_delete on public.service_scripts;
create policy service_scripts_delete on public.service_scripts
  for delete using (organization_id in (select public.fn_user_org_ids())
                    and public.fn_role_at_least(organization_id, 'manager'));

drop policy if exists service_script_versions_select on public.service_script_versions;
create policy service_script_versions_select on public.service_script_versions
  for select using (organization_id in (select public.fn_user_org_ids()));
drop policy if exists service_script_versions_delete on public.service_script_versions;
create policy service_script_versions_delete on public.service_script_versions
  for delete using (organization_id in (select public.fn_user_org_ids())
                    and public.fn_role_at_least(organization_id, 'manager'));

drop policy if exists service_script_runs_select on public.service_script_runs;
create policy service_script_runs_select on public.service_script_runs
  for select using (organization_id in (select public.fn_user_org_ids()));

drop policy if exists service_script_events_select on public.service_script_events;
create policy service_script_events_select on public.service_script_events
  for select using (organization_id in (select public.fn_user_org_ids()));

revoke all on public.service_scripts, public.service_script_versions,
              public.service_script_runs, public.service_script_events from anon;
revoke insert, update, truncate on public.service_script_versions from authenticated;
revoke insert, update, delete, truncate on public.service_script_runs from authenticated;
revoke insert, update, delete, truncate on public.service_script_events from authenticated;
revoke truncate on public.service_scripts from authenticated;

comment on table public.service_scripts is
  'Roteiro de atendimento: perguntas em ordem que a IA faz durante a conversa. `draft` é o que a tela edita; a versão publicada fica em service_script_versions.';
comment on column public.service_scripts.draft is
  'Documento do roteiro (lib/roteiros/schema.ts): passos, ao_finalizar, max_tentativas_pergunta, gatilhos, expira_em_horas, pode_recomecar.';

-- ── C. o que vinha do motor de Follow-up ──────────────────────────────────────
-- Conversão do grafo (trigger → perguntas/skills → fim) para a lista. Temporária: só
-- existe nesta sessão. Segue as arestas a partir do gatilho, como `mapearChecklist`.
create or replace function pg_temp.roteiro_do_grafo(g jsonb) returns jsonb
language plpgsql as $f$
declare
  atual jsonb;
  passos jsonb := '[]'::jsonb;
  fim jsonb;
  prox text;
  visitados text[] := '{}';
  contador int := 0;
  s jsonb := coalesce(g->'settings', '{}'::jsonb);
  nos jsonb := coalesce(g->'nodes', '[]'::jsonb);
  arestas jsonb := coalesce(g->'edges', '[]'::jsonb);
  res jsonb;
begin
  select n into atual from jsonb_array_elements(nos) n where n->>'type' = 'trigger' limit 1;
  while atual is not null and contador < 200 loop
    contador := contador + 1;
    if (atual->>'id') = any (visitados) then exit; end if;
    visitados := visitados || (atual->>'id');
    if atual->>'type' = 'collect' then
      passos := passos || jsonb_build_array(
        jsonb_build_object('id', atual->>'id', 'tipo', 'pergunta') || coalesce(atual->'config', '{}'::jsonb));
    elsif atual->>'type' = 'skill' then
      passos := passos || jsonb_build_array(jsonb_build_object(
        'id', atual->>'id', 'tipo', 'skill', 'skill_name', atual->'config'->>'skill_name'));
    elsif atual->>'type' = 'end' then
      fim := atual->'config'->'ao_finalizar';
      exit;
    end if;
    prox := null;
    select e->>'target' into prox from jsonb_array_elements(arestas) e where e->>'source' = atual->>'id' limit 1;
    if prox is null then exit; end if;
    select n into atual from jsonb_array_elements(nos) n where n->>'id' = prox limit 1;
  end loop;
  res := jsonb_build_object(
    'passos', passos,
    'max_tentativas_pergunta', coalesce((s->>'max_tentativas_pergunta')::int, 3));
  if fim is not null and jsonb_typeof(fim) = 'object' then res := res || jsonb_build_object('ao_finalizar', fim); end if;
  if jsonb_typeof(s->'gatilhos') = 'array' then res := res || jsonb_build_object('gatilhos', s->'gatilhos'); end if;
  if (s->>'expira_em_horas') ~ '^[0-9]{1,3}$' then res := res || jsonb_build_object('expira_em_horas', (s->>'expira_em_horas')::int); end if;
  if s->>'pode_recomecar' = 'true' then res := res || jsonb_build_object('pode_recomecar', true); end if;
  return res;
end
$f$;

do $copiar$
begin
  if to_regclass('public.followup_flow_pointers') is null
     or not exists (select 1 from information_schema.columns
                     where table_schema = 'public' and table_name = 'followup_flow_pointers' and column_name = 'surface') then
    return;
  end if;

  -- os roteiros, com o mesmo id (os roteadores continuam apontando para eles)
  insert into public.service_scripts (id, organization_id, name, status, draft, created_at, updated_at)
  select p.id, p.organization_id, p.name, 'draft',
         pg_temp.roteiro_do_grafo(coalesce(p.draft_graph, v.graph, '{}'::jsonb)),
         p.created_at, p.updated_at
    from public.followup_flow_pointers p
    left join public.followup_flow_versions v on v.id = p.active_version_id
   where p.surface = 'atendimento'
  on conflict (id) do nothing;

  -- as versões que alguém ainda usa (a ativa e as das execuções)
  insert into public.service_script_versions (id, organization_id, script_id, definition, created_by, created_at)
  select v.id, v.organization_id, p.id, pg_temp.roteiro_do_grafo(v.graph), v.created_by, v.created_at
    from public.followup_flow_versions v
    join public.followup_flow_pointers p on p.id = v.pointer_id and p.organization_id = v.organization_id
   where p.surface = 'atendimento'
  on conflict (id) do nothing;

  -- o estado de cada roteiro (agora que as versões existem)
  update public.service_scripts s
     set status = p.status,
         active_version_id = case
           when exists (select 1 from public.service_script_versions sv where sv.id = p.active_version_id)
             then p.active_version_id end
    from public.followup_flow_pointers p
   where p.id = s.id and p.surface = 'atendimento'
     and s.status = 'draft' and p.status <> 'draft'
     and (p.status <> 'active'
          or exists (select 1 from public.service_script_versions sv where sv.id = p.active_version_id));

  -- as execuções (todas: "já concluiu" e o resumo do roteiro anterior leem as concluídas)
  insert into public.service_script_runs
    (id, organization_id, script_id, version_id, contact_id, conversation_id, status, outcome, cancel_reason,
     started_at, completed_at, updated_at)
  select e.id, e.organization_id, e.pointer_id, e.version_id, e.contact_id, e.conversation_id,
         case e.status when 'coletando' then 'collecting' when 'completed' then 'completed' else 'cancelled' end,
         e.outcome, e.cancel_reason, e.started_at, e.completed_at, e.updated_at
    from public.followup_enrollments e
    join public.followup_flow_pointers p on p.id = e.pointer_id
   where p.surface = 'atendimento'
     and exists (select 1 from public.service_script_versions sv where sv.id = e.version_id)
  on conflict (id) do nothing;

  insert into public.service_script_events
    (id, organization_id, run_id, step_id, event_type, payload, idempotency_key, created_at)
  select ev.id, ev.organization_id, ev.enrollment_id, ev.node_id, ev.event_type, ev.payload, ev.idempotency_key, ev.created_at
    from public.followup_enrollment_events ev
   where ev.event_type in (
           'roteiro_iniciado', 'roteiro_mensagem', 'roteiro_resposta', 'roteiro_fora_do_fluxo',
           'roteiro_tentativa', 'roteiro_pergunta_feita', 'roteiro_concluido', 'roteiro_encadeou',
           'roteiro_cancelado', 'roteiro_expirado')
     and exists (select 1 from public.service_script_runs r where r.id = ev.enrollment_id)
  on conflict do nothing;

  -- o que estava vivo no motor antigo passa a viver só na tabela nova
  update public.followup_enrollments e
     set status = 'cancelled', cancel_reason = 'Movido para os roteiros de atendimento',
         completed_at = now(), updated_at = now()
   where e.status = 'coletando';
end
$copiar$;

-- ── D. o ponteiro do roteador passa a apontar para o roteiro novo ─────────────
-- A coluna mantém o nome `flow_pointer_id` (renomear arrastaria o roteador inteiro por
-- nada); só a tabela de destino muda.
do $fk$
declare
  v_def text;
begin
  select pg_get_constraintdef(c.oid) into v_def
    from pg_constraint c
   where c.conrelid = 'public.ai_router_members'::regclass
     and c.conname = 'ai_router_members_roteiro_mesma_org';
  if v_def is not null and v_def like '%service_scripts%' then
    return;
  end if;

  update public.ai_router_members m
     set flow_pointer_id = null
   where m.flow_pointer_id is not null
     and not exists (select 1 from public.service_scripts s
                      where s.id = m.flow_pointer_id and s.organization_id = m.organization_id);

  alter table public.ai_router_members drop constraint if exists ai_router_members_flow_pointer_mesma_org,
    drop constraint if exists ai_router_members_roteiro_mesma_org;
  alter table public.ai_router_members
    add constraint ai_router_members_roteiro_mesma_org
    foreign key (organization_id, flow_pointer_id)
    references public.service_scripts (organization_id, id)
    on delete set null (flow_pointer_id);
end
$fk$;

comment on column public.ai_router_members.flow_pointer_id is
  'Roteiro de atendimento (service_scripts) que começa quando esta intenção casa. NULL = só roteia o agente. FK composta: só roteiro da mesma organização. O nome é herdado do motor de Follow-up.';

-- ── E. LGPD, humano, opt-out e prazo: as funções que já existiam, agora sobre a tabela nova ──
create or replace function public.fn_contato_anonimizado_encerra_roteiro()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.service_script_runs
     set status = 'cancelled',
         cancel_reason = 'Contato anonimizado (LGPD)',
         completed_at = now(),
         updated_at = now()
   where organization_id = new.organization_id
     and contact_id = new.id
     and status = 'collecting';
  return new;
end
$$;

revoke all on function public.fn_contato_anonimizado_encerra_roteiro() from public;
revoke execute on function public.fn_contato_anonimizado_encerra_roteiro() from anon;
revoke execute on function public.fn_contato_anonimizado_encerra_roteiro() from authenticated;

create or replace function public.fn_contato_encerra_roteiro_com_humano_ou_opt_out()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_motivo text;
begin
  if new.is_blocked = true and coalesce(old.is_blocked, false) = false then
    v_motivo := 'opt_out';
  elsif new.force_human = true and coalesce(old.force_human, false) = false then
    v_motivo := 'humano_assumiu';
  else
    return new;
  end if;

  with encerrados as (
    update public.service_script_runs
       set status = 'cancelled',
           cancel_reason = case v_motivo when 'opt_out' then 'Contato pediu para parar (opt-out)'
                                         else 'Humano assumiu o atendimento' end,
           completed_at = now(),
           updated_at = now()
     where organization_id = new.organization_id
       and contact_id = new.id
       and status = 'collecting'
    returning id, organization_id
  )
  insert into public.service_script_events
    (organization_id, run_id, event_type, payload, idempotency_key)
  select organization_id, id, 'roteiro_cancelado',
         jsonb_build_object('motivo', v_motivo), 'roteiro_cancelado:' || v_motivo
    from encerrados
  on conflict do nothing;
  return new;
end
$$;

revoke all on function public.fn_contato_encerra_roteiro_com_humano_ou_opt_out() from public;
revoke execute on function public.fn_contato_encerra_roteiro_com_humano_ou_opt_out() from anon;
revoke execute on function public.fn_contato_encerra_roteiro_com_humano_ou_opt_out() from authenticated;

create or replace function public.fn_encerrar_roteiros_vencidos(p_limite int default 200)
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_encerrados int;
begin
  with vencidos as (
    select r.id
      from public.service_script_runs r
      join public.service_script_versions v on v.id = r.version_id and v.organization_id = r.organization_id
     where r.status = 'collecting'
       and greatest(
             r.started_at,
             coalesce((select max(ev.created_at) from public.service_script_events ev
                        where ev.run_id = r.id and ev.organization_id = r.organization_id
                          and ev.event_type = 'roteiro_mensagem'), r.started_at)
           ) < now() - make_interval(hours => case
             when (v.definition->>'expira_em_horas') ~ '^[0-9]{1,4}$'
               then greatest(1, (v.definition->>'expira_em_horas')::int)
             else 72 end)
     order by r.started_at
     limit greatest(1, least(coalesce(p_limite, 200), 1000))
     for update of r skip locked
  ),
  encerrados as (
    update public.service_script_runs r
       set status = 'cancelled',
           cancel_reason = 'Roteiro expirou sem resposta',
           completed_at = now(),
           updated_at = now()
      from vencidos
     where r.id = vencidos.id and r.status = 'collecting'
    returning r.id, r.organization_id
  ),
  eventos as (
    insert into public.service_script_events
      (organization_id, run_id, event_type, payload, idempotency_key)
    select organization_id, id, 'roteiro_expirado', '{}'::jsonb, 'roteiro_expirado'
      from encerrados
    on conflict do nothing
    returning 1
  )
  select count(*)::int into v_encerrados from encerrados;
  return v_encerrados;
end
$$;

revoke all on function public.fn_encerrar_roteiros_vencidos(int) from public;
revoke execute on function public.fn_encerrar_roteiros_vencidos(int) from anon;
revoke execute on function public.fn_encerrar_roteiros_vencidos(int) from authenticated;
grant execute on function public.fn_encerrar_roteiros_vencidos(int) to service_role;

-- Contatos fundidos (nono dígito): fica a execução viva mais nova; o excedente é encerrado
-- com o evento na trilha. Idempotente — o encerrado deixa de ser 'collecting'.
with vivos as (
  select r.id, r.organization_id,
         row_number() over (
           partition by r.organization_id, coalesce(c.is_merged_into, c.id)
           order by r.started_at desc, r.id desc
         ) as posicao
    from public.service_script_runs r
    join public.contacts c on c.id = r.contact_id and c.organization_id = r.organization_id
   where r.status = 'collecting'
),
encerrados as (
  update public.service_script_runs r
     set status = 'cancelled', cancel_reason = 'nono_digito_merge', completed_at = now(), updated_at = now()
    from vivos v
   where r.id = v.id and v.posicao > 1
  returning r.id, r.organization_id
)
insert into public.service_script_events (organization_id, run_id, event_type, payload, idempotency_key)
select organization_id, id, 'roteiro_cancelado', '{"motivo":"nono_digito_merge"}'::jsonb,
       'roteiro_cancelado:nono_digito_merge'
  from encerrados
on conflict do nothing;
update public.service_script_runs t set contact_id = c.is_merged_into
  from public.contacts c where t.contact_id = c.id and c.is_merged_into is not null;

notify pgrst, 'reload schema';
