-- manifest: **O motor de Follow-up sai do banco: oito tabelas `followup_*`, os recibos de recuperação da agenda e as funções, gatilhos e pontas soltas que só ele usava.** Aborta se houver execução viva, fluxo ativo ou fluxo publicado sem regra convertida. `fn_appointment_change_core`, `fn_org_parada_descarta_fila`, `fn_reativar_organizacao` e `fn_followup_generation_write` (guarda dos turnos de retorno em `job_queue`) são reescritas sem citar as tabelas.

create or replace function public.fn_appointment_change_core(p_org uuid,p_id uuid,p_revision bigint,p_patch jsonb,p_remote boolean,p_base jsonb)
returns jsonb language plpgsql security definer set search_path=public as $$
declare a public.calendar_appointments; contact uuid; origin jsonb; event_id uuid;
begin
 if p_remote and (auth.uid() is not null or (p_patch-'starts_at'-'ends_at'-'time_zone'-'status'-'cancellation_reason')<>'{}'::jsonb or coalesce(p_patch->>'status','cancelled')<>'cancelled') then raise exception 'google_patch_forbidden' using errcode='42501';end if;
 if auth.uid() is not null and (not public.fn_role_at_least(p_org,'agent') or not public.fn_support_write_allowed(p_org)) then raise exception 'appointment_forbidden' using errcode='42501'; end if;
 if auth.uid() is not null and not public.fn_session_mfa_proven() then raise exception 'appointment_mfa_required' using errcode='42501';end if;
 select contact_id into contact from public.calendar_appointments where organization_id=p_org and id=p_id;
 if not found then raise exception 'appointment_not_found' using errcode='P0002'; end if;
 if contact is not null then perform public.fn_service_lock(p_org,contact); end if;
 select * into a from public.calendar_appointments where organization_id=p_org and id=p_id for update;
 if a.contact_id is distinct from contact or a.revision is distinct from p_revision then raise exception 'appointment_stale' using errcode='PT409'; end if;
 -- A AGENDA DO COLEGA É UMA OPÇÃO DA ORGANIZAÇÃO (migration 0343, issue #978).
 if auth.uid() is not null and not public.fn_role_at_least(p_org,'manager')
    and not public.fn_colegas_podem_mexer_na_agenda(p_org)
    and a.owner_user_id is distinct from auth.uid() then
  raise exception 'appointment_do_colega' using errcode='42501';
 end if;
 if p_remote and a.status not in ('pending','confirmed') then raise exception 'google_outcome_protected' using errcode='PT409';end if;
 if a.status='cancelled' then raise exception 'appointment_cancelled' using errcode='22023'; end if;
 if contact is not null then origin:=jsonb_build_object('kind','command','observed',public.fn_service_observe_command(p_org,contact)); end if;
 update public.calendar_appointments set
  google_base_projection=case when p_remote then p_base else google_base_projection end,
  starts_at=case when p_patch?'starts_at' then (p_patch->>'starts_at')::timestamptz else starts_at end,
  ends_at=case when p_patch?'ends_at' then (p_patch->>'ends_at')::timestamptz else ends_at end,
  time_zone=coalesce(p_patch->>'time_zone',time_zone),
  status=coalesce(p_patch->>'status',status),
  cancelled_at=case when p_patch->>'status'='cancelled' then now() else cancelled_at end,
  cancellation_reason=case when p_patch?'cancellation_reason' then p_patch->>'cancellation_reason' else cancellation_reason end,
  notes=case when p_patch?'notes' then p_patch->>'notes' else notes end,
  guest_email=case when p_patch?'guest_email' then p_patch->>'guest_email' else guest_email end,
  outcome_message_id=case when p_patch?'outcome_message_id' then (p_patch->>'outcome_message_id')::uuid else null end,
  confirmation_next_at=case when p_patch?'confirmation_next_at' then (p_patch->>'confirmation_next_at')::timestamptz else confirmation_next_at end
 where organization_id=p_org and id=p_id returning * into a;
 if p_patch?'confirmation_next_at' and (a.confirmation_next_at<=now() or a.confirmation_next_at>now()+interval '24 hours') then raise exception 'appointment_invalid_snooze' using errcode='22023'; end if;
 update public.agent_inbox_items set status='resolved',resolved_at=now()
  where organization_id=p_org and ref_kind='appointment' and ref_id=p_id and status='open'
   and (appointment_revision<>a.revision or a.status in ('completed','no_show','cancelled') or p_patch?'confirmation_next_at');
 if contact is not null and a.status='no_show' and a.outcome_recorded_at is not null and a.revision<>p_revision then
  insert into public.event_log(organization_id,event_type,entity_kind,entity_id,payload)
   values(p_org,'appointment.outcome_confirmed','appointment',p_id,
    jsonb_build_object('appointment_revision',a.revision,'service_origin',origin)) returning id into event_id;
 end if;
 return to_jsonb(a);
end; $$;

create or replace function public.fn_org_parada_descarta_fila(p_org uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_entregas    uuid[];
  v_compromisso uuid;
begin
  with falhados as (
    update public.job_queue
       set status = 'failed', last_error = 'org_nao_operante'
     where organization_id = p_org and status = 'pending'
    returning id, kind, payload
  ),
  rascunhos as (
    update public.ai_reply_drafts d
       set status = 'failed', error_code = 'org_suspensa', updated_at = now()
      from falhados f
     where d.organization_id = p_org and d.send_job_id = f.id
       and f.kind = 'approved_reply' and d.status = 'approved'
    returning d.id
  )
  select coalesce(array_agg(f.id) filter (where f.kind = 'transactional_delivery'), '{}')
    into v_entregas
    from falhados f;

  for v_compromisso in
    update public.calendar_appointments a
       set meeting_delivery = a.meeting_delivery
             || jsonb_build_object('state', 'failed', 'error', 'org_suspensa', 'settled_at', now())
     where a.organization_id = p_org
       and a.meeting_delivery_job_id = any(v_entregas)
    returning a.id
  loop
    perform public.fn_meet_notice(p_org, v_compromisso, 'failed');
  end loop;
end;
$$;

create or replace function public.fn_reativar_organizacao(
  p_org uuid, p_kind_exigido text, p_ator uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status    text;
  v_kind      text;
  v_desde     timestamptz;
  v_conversas integer := 0;
  -- 0583 (acabamento 22 da PR 1): o que a suspensão parou sem avisar ninguém.
  v_ultima_volta timestamptz;
  v_agendamentos integer := 0;
  v_passos       integer := 0;
begin
  if p_kind_exigido is null or p_kind_exigido not in ('administrativa', 'cobranca') then
    raise exception 'tipo_de_suspensao_invalido' using errcode = '22023';
  end if;

  select o.status, coalesce(o.suspended_kind, 'administrativa'), o.suspended_at
    into v_status, v_kind, v_desde
    from public.organizations o
   where o.id = p_org
     for update;
  if not found then
    raise exception 'organization_not_found' using errcode = 'P0002';
  end if;

  if v_status <> 'suspended' then
    return jsonb_build_object('changed', false, 'motivo', 'nao_suspensa');
  end if;
  if v_kind <> p_kind_exigido then
    return jsonb_build_object('changed', false, 'motivo',
      case v_kind when 'cobranca' then 'suspensao_de_cobranca' else 'suspensao_administrativa' end);
  end if;

  update public.organizations
     set status = 'active',
         suspended_kind = null,
         suspended_at = null,
         suspended_reason = null,
         suspended_by = null
   where id = p_org;

  perform public.fn_org_parada_descarta_fila(p_org);

  if v_desde is not null then
    select count(*) into v_conversas
      from public.conversations c
     where c.organization_id = p_org
       and not c.is_group
       and c.last_inbound_at >= v_desde;

    -- 0583: disparo único que venceu com a org parada e que o scheduler
    -- DESLIGOU (lib/agent-engine/cron/scheduler.ts: `enabled = false,
    -- last_error = 'org_nao_operante'`). O recorrente só é adiado e segue vivo.
    -- Só `followup_turn`: é o mesmo recorte da fila de IA › Follow-ups
    -- (app/api/v1/ai/followups/queue/route.ts), para onde o aviso manda; um
    -- disparo único de outro job_kind seria contado e não apareceria em tela.
    select count(*) into v_agendamentos
      from public.cron_jobs cj
     where cj.organization_id = p_org
       and cj.kind = 'at'
       and cj.job_kind = 'followup_turn'
       and not cj.enabled
       and cj.last_error = 'org_nao_operante'
       and cj.updated_at >= v_desde;
  end if;

  -- 0583: turno de retorno agendado que a parada falhou. Desde a unificação das automações
  -- (0752) nada o refaz sozinho: todo turno falhado por `org_nao_operante` conta. `job_queue` não
  -- tem `updated_at`: a janela é "criado depois da volta anterior", porque o que
  -- estava na fila numa volta anterior já foi falhado e contado nela. Lido ANTES
  -- de gravar o `tenant.reactivated` desta volta.
  select max(e.created_at) into v_ultima_volta
    from public.event_log e
   where e.organization_id = p_org and e.event_type = 'tenant.reactivated';
  select count(*) into v_passos
    from public.job_queue j
   where j.organization_id = p_org
     and j.kind = 'followup_turn'
     and j.status = 'failed'
     and j.last_error = 'org_nao_operante'
     and j.created_at > coalesce(v_ultima_volta, '-infinity'::timestamptz);

  if v_conversas + v_agendamentos + v_passos > 0 then
    insert into public.agent_inbox_items (organization_id, kind, severity, title, body)
    values (p_org, 'org_reativada', 'warn',
            -- 0583: sem conversa, o título não promete conversa.
            case when v_conversas > 0
              then 'A conta foi reativada — há conversas para revisar'
              else 'A conta foi reativada — há agendamentos e follow-ups para revisar'
            end,
            -- Só o fato: o que fazer é a orientação do aviso na tela
            -- (lib/ai/inbox-destino.ts, org_reativada), que sabe das abas.
            -- 0583: concat_ws pula o nulo; só conversas = o texto da 0501, byte a byte.
            concat_ws(' ',
              case when v_conversas = 1
                then '1 conversa recebeu mensagem enquanto a conta estava suspensa.'
                when v_conversas > 1
                then format('%s conversas receberam mensagem enquanto a conta estava suspensa.', v_conversas)
              end,
              case when v_agendamentos = 1
                then '1 agendamento de disparo único venceu durante a suspensão e não foi disparado.'
                when v_agendamentos > 1
                then format('%s agendamentos de disparo único venceram durante a suspensão e não foram disparados.', v_agendamentos)
              end,
              case when v_passos = 1
                then '1 passo de follow-up foi descartado durante a suspensão; confira o follow-up do contato.'
                when v_passos > 1
                then format('%s passos de follow-up foram descartados durante a suspensão; confira o follow-up dos contatos.', v_passos)
              end));
  end if;

  insert into public.event_log (organization_id, event_type, entity_kind, entity_id, payload)
  values (p_org, 'tenant.reactivated', 'organization', p_org,
          jsonb_build_object('tenant_id', p_org, 'kind', v_kind,
                             'reactivated_by', p_ator, 'conversas_com_mensagem', v_conversas,
                             -- 0583
                             'agendamentos_desligados', v_agendamentos, 'passos_descartados', v_passos));

  -- 0583, passo 7: a régua recomeça; um aviso da dívida anterior não vale para a próxima.
  update public.cobranca_assinaturas
     set ultimo_aviso = null, ultimo_aviso_em = null
   where organization_id = p_org;

  return jsonb_build_object('changed', true);
end;
$$;

create or replace function public.fn_followup_generation_write()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
 -- O turno de retorno agendado (job_queue.kind = 'followup_turn') é interno: sessão de usuário
 -- não o escreve, e a origem dele não muda. (Até a 0752 este gatilho também guardava os eventos
 -- do motor de Follow-up; a tabela saiu e ficou só a parte da fila.)
 -- DELETE que chega em CASCATA não é escrita de retorno: o gatilho é BEFORE ROW, e o DELETE vindo
 -- de `on delete cascade` roda com `pg_trigger_depth() > 1` (apagar o contato ou a organização
 -- leva junto os registros internos). O DELETE direto (profundidade 1, com `auth.uid()`) cai na
 -- recusa abaixo.
 if tg_op='DELETE' and pg_trigger_depth()>1 then return old; end if;
 if auth.uid() is not null and ((tg_op<>'DELETE' and new.kind='followup_turn') or (tg_op<>'INSERT' and old.kind='followup_turn')) then
  raise exception 'followup_job_internal' using errcode='42501';
 end if;
 if tg_op='UPDATE' and old.kind='followup_turn' then
  if new.organization_id<>old.organization_id or new.contact_id is distinct from old.contact_id or new.kind<>old.kind
   or new.payload->'followup_enrollment_id' is distinct from old.payload->'followup_enrollment_id'
   or new.payload->'node_id' is distinct from old.payload->'node_id'
   or new.payload->'source_step_key' is distinct from old.payload->'source_step_key'
  then raise exception 'followup_job_origin_immutable' using errcode='42501'; end if;
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end; $function$;

-- O aviso da Central deixa de consultar a inscrição do follow-up (0752): o ramo `followup_enrollment` da policy de
-- recorte (0751, departamentos) aponta para a tabela que cai abaixo; sem trocá-la o drop seria recusado. Sobra o `else true`.
drop policy if exists recorte_permissoes on public.agent_inbox_items;
create policy recorte_permissoes on public.agent_inbox_items as restrictive for all to authenticated
  using (
    organization_id in (select public.fn_orgs_sem_recorte())
    or (select public.fn_is_platform_admin())
    or case ref_kind
         when 'conversation' then exists (select 1 from public.conversations c where c.id = ref_id)
         when 'lead' then exists (select 1 from public.crm_leads l where l.id = ref_id)
         when 'contact' then exists (select 1 from public.contacts k where k.id = ref_id)
         when 'channel_session' then exists (select 1 from public.channel_sessions s where s.id = ref_id)
         when 'proposal' then exists (select 1 from public.crm_proposals p where p.id = ref_id)
         when 'agent_case' then exists (select 1 from public.agent_cases a where a.id = ref_id)
         else true end
  );

-- O gerador de recortes (0751) listava as tabelas do motor que cai aqui (0752): sai da lista.
create or replace function public.fn_aplicar_recorte_de_permissoes()
returns void language plpgsql set search_path = public as $$
declare t record; cond text; tem text[];
begin
  for t in
    select c.oid, c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind in ('r', 'p') and c.relrowsecurity
       and has_any_column_privilege('authenticated', c.oid, 'select')
       and exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'organization_id' and not a.attisdropped)
       and c.relname not in ('conversations','crm_leads','contacts','channel_sessions','crm_pipelines','messages',
                             'crm_tasks','calendar_appointments','lgpd_requests')
  loop
    select coalesce(array_agg(a.attname::text), '{}') into tem from pg_attribute a
     where a.attrelid = t.oid and not a.attisdropped and a.atttypid = 'uuid'::regtype
       and a.attname in ('conversation_id','lead_id','contact_id','pipeline_id','channel_session_id');
    continue when tem = '{}';
    cond := 'true';
    if 'conversation_id' = any (tem) then
      cond := cond || format(' and (conversation_id is null or exists (select 1 from public.conversations c where c.id = %I.conversation_id))', t.relname);
    end if;
    if 'lead_id' = any (tem) then
      cond := cond || format(' and (lead_id is null or exists (select 1 from public.crm_leads l where l.id = %I.lead_id))', t.relname);
    end if;
    if 'pipeline_id' = any (tem) then
      cond := cond || format(' and (pipeline_id is null or exists (select 1 from public.crm_pipelines p where p.id = %I.pipeline_id))', t.relname);
    end if;
    -- Contato e canal só decidem quando não há conversa nem negócio para decidir.
    if 'contact_id' = any (tem) then
      cond := cond || ' and (contact_id is null'
        || case when 'conversation_id' = any (tem) then ' or conversation_id is not null' else '' end
        || case when 'lead_id' = any (tem) then ' or lead_id is not null' else '' end
        || format(' or exists (select 1 from public.contacts k where k.id = %I.contact_id))', t.relname);
    end if;
    if 'channel_session_id' = any (tem) then
      cond := cond || ' and (channel_session_id is null'
        || case when 'conversation_id' = any (tem) then ' or conversation_id is not null' else '' end
        || format(' or exists (select 1 from public.channel_sessions s where s.id = %I.channel_session_id))', t.relname);
    end if;
    execute format('drop policy if exists recorte_permissoes on public.%I', t.relname);
    execute format('create policy recorte_permissoes on public.%I as restrictive for all to authenticated using ('
      || 'organization_id is null or organization_id in (select public.fn_orgs_sem_recorte()) or (select public.fn_is_platform_admin()) or (%s))',
      t.relname, cond);
  end loop;

  -- Filhos cujo pai já tem recorte, mas por uma coluna de outro nome: seguem o pai.
  for t in select * from (values
      ('agent_case_events', 'case_id', 'agent_cases'),
      ('crm_proposal_items', 'proposal_id', 'crm_proposals'),
      ('automation_run_steps', 'run_id', 'automation_rule_runs'),
      ('service_script_events', 'run_id', 'service_script_runs')
    ) v(relname, coluna, pai) where to_regclass('public.' || v.relname) is not null
  loop
    execute format('drop policy if exists recorte_permissoes on public.%I', t.relname);
    execute format('create policy recorte_permissoes on public.%I as restrictive for all to authenticated using ('
      || 'organization_id is null or organization_id in (select public.fn_orgs_sem_recorte()) or (select public.fn_is_platform_admin())'
      || ' or %I.%I is null or exists (select 1 from public.%I p where p.id = %I.%I))',
      t.relname, t.relname, t.coluna, t.pai, t.relname, t.coluna);
  end loop;

  -- Conteúdo de módulo (o texto do agente, a regra da automação): some com "sem acesso". O NOME do agente e do fluxo
  -- continua legível, porque a conversa e o funil o mostram.
  for t in select * from (values
      ('ai_agent_versions','agentes'), ('service_script_versions','agentes'), ('ai_faq_items','agentes'),
      ('org_memory_entries','agentes'), ('org_memory_versions','agentes'), ('ai_chunks','agentes'),
      ('automation_rules','automacoes'), ('automation_run_steps','automacoes')
    ) v(relname, recurso) where to_regclass('public.' || v.relname) is not null
  loop
    execute format('drop policy if exists recorte_modulo on public.%I', t.relname);
    execute format('create policy recorte_modulo on public.%I as restrictive for all to authenticated using ('
      || 'organization_id is null or organization_id in (select public.fn_orgs_sem_recorte()) or (select public.fn_is_platform_admin())'
      || ' or exists (select 1 from public.fn_meus_recortes() r where r.organization_id = %I.organization_id and r.%I <> ''nenhum''))',
      t.relname, t.relname, t.recurso);
  end loop;
end $$;
revoke execute on function public.fn_aplicar_recorte_de_permissoes() from public, anon, authenticated, service_role;

do $mig0752$
declare
  fk record;
begin
  -- A GUARDA. Esta etapa não tem volta pelo app: só se derruba o motor antigo se nada dele ainda corre
  -- e se todo fluxo que chegou a ser publicado já virou regra (`automation_rules.converted_from_flow_id`).
  -- Reaplicada depois que as tabelas já saíram, não há o que guardar (to_regclass): a migration é idempotente.
  if to_regclass('public.followup_enrollments') is not null
     and to_regclass('public.followup_flow_pointers') is not null then
    if exists (select 1 from public.followup_enrollments
                where status in ('active','waiting_reply','dormente','paused_handoff','paused_manual')) then
      raise exception 'followup_ainda_tem_execucao_viva' using errcode = 'P0001';
    end if;
    if exists (select 1 from public.followup_flow_pointers where status = 'active') then
      raise exception 'followup_ainda_tem_fluxo_ativo' using errcode = 'P0001';
    end if;
    if exists (select 1 from public.followup_flow_pointers p
                where p.active_version_id is not null
                  and not exists (select 1 from public.automation_rules r where r.converted_from_flow_id = p.id)) then
      raise exception 'followup_fluxo_publicado_sem_conversao' using errcode = 'P0001';
    end if;
  end if;

  drop trigger if exists followup_redigir_ao_anonimizar on public.contacts;
  drop trigger if exists trg_appointment_inbound on public.messages;

  drop function if exists public.fn_appointment_enrollment_current(uuid,uuid,text);
  drop function if exists public.fn_appointment_recover(uuid,uuid);
  drop function if exists public.fn_claim_due_followup_enrollments(integer,integer);
  drop function if exists public.fn_expurgar_execucoes_de_automacao(integer,integer);
  drop function if exists public.fn_expurgar_payloads_de_automacao(integer,integer);
  drop function if exists public.fn_followup_apply_step(uuid,uuid,bigint,jsonb,jsonb);
  drop function if exists public.fn_followup_job_current(uuid,uuid,uuid,text);
  drop function if exists public.fn_followup_patch(uuid,uuid,bigint,jsonb);
  drop function if exists public.fn_followup_protected_execution_ids();
  drop function if exists public.fn_followup_turno_descartado(uuid,uuid);
  drop function if exists public.fn_publish_followup_flow_version(uuid,uuid,jsonb,uuid);
  drop function if exists public.fn_redigir_payloads_execucao(uuid,uuid);

  -- Chave estrangeira de FORA que ainda aponte para elas cai antes (o baseline reaplicado recria, por exemplo,
  -- a de `ai_router_members` que a 0745 tirou). Sem isto o drop abaixo recusaria com "other objects depend on them".
  for fk in
    select c.conrelid::regclass as tabela, c.conname
      from pg_constraint c
     where c.contype = 'f'
       and c.confrelid in (select oid from pg_class
                            where relnamespace = 'public'::regnamespace
                              and relname = any (array['followup_enrollment_events', 'followup_enrollments', 'followup_execution_attempt_jobs', 'followup_execution_attempts', 'followup_execution_effects', 'followup_execution_steps', 'followup_flow_pointers', 'followup_flow_versions', 'appointment_recovery_receipts']))
       and c.conrelid not in (select oid from pg_class
                               where relnamespace = 'public'::regnamespace
                                 and relname = any (array['followup_enrollment_events', 'followup_enrollments', 'followup_execution_attempt_jobs', 'followup_execution_attempts', 'followup_execution_effects', 'followup_execution_steps', 'followup_flow_pointers', 'followup_flow_versions', 'appointment_recovery_receipts']))
  loop
    execute format('alter table %s drop constraint %I', fk.tabela, fk.conname);
  end loop;

  -- Uma instrução só: as chaves estrangeiras entre as tabelas (e a dos recibos de recuperação da agenda,
  -- que apontavam para o fluxo e a inscrição) caem juntas, sem CASCADE.
  drop table if exists
    public.followup_enrollment_events,
    public.followup_enrollments,
    public.followup_execution_attempt_jobs,
    public.followup_execution_attempts,
    public.followup_execution_effects,
    public.followup_execution_steps,
    public.followup_flow_pointers,
    public.followup_flow_versions,
    public.appointment_recovery_receipts;

  drop function if exists public.fn_appointment_inbound();
  drop function if exists public.fn_enrollment_herda_contrato_da_versao();
  drop function if exists public.fn_enrollment_superficie_coerente();
  drop function if exists public.fn_followup_execution_origin_immutable();
  drop function if exists public.fn_followup_revision();
  drop function if exists public.fn_followup_snapshot_privacy_guard();
  drop function if exists public.fn_redigir_execucoes_ao_anonimizar_contato();
  drop function if exists public.fn_superficie_do_fluxo_imutavel();
end
$mig0752$;

-- Os avisos do motor antigo que ainda estavam abertos deixam de ter o que cobrar: o fluxo e a inscrição
-- a que apontavam não existem mais. As linhas ficam, resolvidas, como histórico.
update public.agent_inbox_items
   set status = 'resolved', resolved_at = now()
 where status = 'open'
   and kind in ('followup_sem_agente', 'followup_dead');
