-- manifest: Formulários separados de webhooks: webhook_sources aceita kind='form' (form_config, funil opcional só em formulário), webhook_lead_captures guarda source_kind, resultado do webhook externo e os desfechos atualizado/contato, fn_forms_resumo conta os envios, e o evento form.submitted ganha origem de atendimento e vira reservado ao servidor
-- (a) A fonte ganha a espécie 'form'. Mesma tabela de propósito: o limite do plano (max_webhooks), a RLS, a
--     retenção e a cascata da LGPD valem para o formulário sem uma segunda cópia.
alter table public.webhook_sources
  add column if not exists form_config jsonb not null default '{}'::jsonb;
alter table public.webhook_sources drop constraint if exists webhook_sources_kind_check;
alter table public.webhook_sources
  add constraint webhook_sources_kind_check check (kind in ('lead_capture','form'));
-- Formulário pode criar só o contato, sem funil. Webhook continua exigindo destino.
alter table public.webhook_sources alter column default_pipeline_id drop not null;
alter table public.webhook_sources alter column default_stage_id drop not null;
alter table public.webhook_sources drop constraint if exists webhook_sources_destino_check;
alter table public.webhook_sources
  add constraint webhook_sources_destino_check check (
    (default_pipeline_id is null) = (default_stage_id is null)
    and (kind = 'form' or default_pipeline_id is not null)
  );
comment on column public.webhook_sources.form_config is
  'Só em kind=form: responsável, etiquetas, reenvio, textos, aparência e pós-envio. Contrato em lib/forms/definicao.ts.';

-- (b) O histórico sabe de que espécie veio (sobrevive à exclusão da fonte) e no que deu o webhook externo.
alter table public.webhook_lead_captures
  add column if not exists source_kind text not null default 'lead_capture';
alter table public.webhook_lead_captures
  add column if not exists external_webhook_status text;
alter table public.webhook_lead_captures drop constraint if exists webhook_lead_captures_source_kind_check;
alter table public.webhook_lead_captures
  add constraint webhook_lead_captures_source_kind_check check (source_kind in ('lead_capture','form'));
alter table public.webhook_lead_captures drop constraint if exists webhook_lead_captures_external_webhook_status_check;
alter table public.webhook_lead_captures
  add constraint webhook_lead_captures_external_webhook_status_check
  check (external_webhook_status is null or external_webhook_status in ('pendente','entregue','falhou'));
alter table public.webhook_lead_captures drop constraint if exists webhook_lead_captures_outcome_check;
alter table public.webhook_lead_captures
  add constraint webhook_lead_captures_outcome_check
  check (outcome in ('criado','duplicado','recusado','atualizado','contato'));
comment on column public.webhook_lead_captures.outcome is
  'criado = virou lead novo; atualizado = reenvio que atualizou o lead aberto (formulário); contato = formulário sem funil, só contato; duplicado = mesmo external_id já capturado antes; recusado = não entrou (reject_reason diz por quê).';

-- (c) Contagens da lista de formulários e da aba Envios. SECURITY INVOKER: a RLS (gerente+) é o portão.
create or replace function public.fn_forms_resumo(p_org uuid)
returns table(form_id uuid, envios bigint, oportunidades bigint, campanha_top text, ultimo_envio timestamptz)
language sql stable security invoker set search_path = '' as $$
  select c.webhook_source_id,
         count(*),
         count(distinct c.lead_id) filter (where c.outcome = 'criado'),
         mode() within group (order by nullif(trim(c.utm ->> 'utm_campaign'), '')),
         max(c.received_at)
    from public.webhook_lead_captures c
   where c.organization_id = p_org
     and c.source_kind = 'form'
     and c.webhook_source_id is not null
     and c.outcome in ('criado','atualizado','contato')
   group by c.webhook_source_id;
$$;
revoke execute on function public.fn_forms_resumo(uuid) from public, anon;
grant execute on function public.fn_forms_resumo(uuid) to authenticated, service_role;

-- (d) Gatilho form.submitted: carimbado com a origem do atendimento (sem isso todo envio da regra morre em
--     service_boundary_stale, a lição da 0551 e da 0759) e reservado ao servidor.
create or replace function public.fn_service_event_contact(p_org uuid,p_event_type text,p_entity_kind text,p_entity_id uuid)
returns table(contact_id uuid,suportado boolean) language plpgsql stable security definer set search_path=public as $$
begin
 if p_event_type in ('lead.created','lead.stage_changed','lead.tag_added') and p_entity_kind='crm_lead' then
   return query select (select l.contact_id from public.crm_leads l where l.organization_id=p_org and l.id=p_entity_id),true;
 elsif p_event_type in ('contact.tag_added','contact.birthday','conversation.silent_for','form.submitted') and p_entity_kind='contact' then
   return query select (select c.id from public.contacts c where c.organization_id=p_org and c.id=p_entity_id),true;
 elsif p_event_type in ('appointment.created','appointment.confirmed','appointment.rescheduled','appointment.cancelled','appointment.completed','appointment.no_show') and p_entity_kind='calendar_appointment' then
   return query select (select a.contact_id from public.calendar_appointments a where a.organization_id=p_org and a.id=p_entity_id),true;
 else
   return query select null::uuid,false;
 end if;
end $$;
revoke all on function public.fn_service_event_contact(uuid,text,text,uuid) from public,anon,authenticated;
grant execute on function public.fn_service_event_contact(uuid,text,text,uuid) to service_role;

create or replace function public.emit_event(p_event_type text, p_entity_kind text, p_entity_id uuid, p_payload jsonb default '{}'::jsonb, p_metadata jsonb default '{}'::jsonb, p_organization_id uuid default null::uuid)
returns uuid
  language plpgsql
  security definer
  set search_path to 'public'
as $$
declare
  v_org_id uuid;
  v_event_id uuid;
  v_contact uuid;
  v_origin jsonb;
begin
  -- Tipos que só o servidor emite (message.received, caso de IA, aniversário, conversa parada, envio de formulário…).
  if auth.uid() is not null and p_event_type in (
    'message.received','appointment.outcome_confirmed',
    'ai.case_opened','ai.case_closed','contact.birthday',
    'conversation.autonomous_turn_revoked','conversation.silent_for','form.submitted'
  ) then
    raise exception 'reserved_message_received' using errcode='42501';
  end if;
  if auth.uid() is not null
     and p_event_type in ('lead.won','lead.lost','lead.reopened','lead.assigned')
     and coalesce(current_setting('deskcomm.desfecho_pelo_negocio', true), '') <> 'on' then
    raise exception 'reserved_message_received' using errcode='42501';
  end if;
  if auth.uid() is not null and (
    coalesce(p_payload,'{}'::jsonb) ?| array['service_origin','service_boundary']
    or coalesce(p_metadata,'{}'::jsonb) ?| array['service_origin','service_boundary']
  ) then raise exception 'reserved_service_origin' using errcode='42501'; end if;
  v_org_id := coalesce(p_organization_id, (public.fn_support_context()->>'organization_id')::uuid);
  if v_org_id is null then
    select organization_id into v_org_id
      from public.user_organizations
      where user_id = auth.uid() and revoked_at is null
      limit 1;
  end if;
  if v_org_id is null then
    raise exception 'emit_event: organization_id obrigatorio';
  end if;

  if auth.uid() is not null
     and not public.fn_role_at_least(v_org_id, 'viewer') then
    raise exception 'caller_not_authorized_for_org'
      using hint = 'emit_event: caller must be an active member of the organization';
  end if;

  if not public.fn_support_write_allowed(v_org_id) then raise exception 'support_readonly' using errcode='42501'; end if;

  -- A origem é reservada ao servidor, então o servidor a escreve: retrato tirado AQUI, no
  -- instante da emissão. Se `fn_service_event_contact` não resolve o tipo, segue sem origem.
  if not (coalesce(p_payload,'{}'::jsonb) ? 'service_origin')
     and not (coalesce(p_metadata,'{}'::jsonb) ? 'service_origin') then
    select f.contact_id into v_contact
      from public.fn_service_event_contact(v_org_id, p_event_type, p_entity_kind, p_entity_id) f;
    if v_contact is not null
       and exists(select 1 from public.contacts
                   where organization_id=v_org_id and id=v_contact
                     and not is_anonymized and is_merged_into is null) then
      v_origin := jsonb_build_object('kind','command',
        'observed', public.fn_service_observe_command(v_org_id, v_contact));
    end if;
  end if;

  insert into public.event_log
    (organization_id, event_type, entity_kind, entity_id, payload, metadata)
  values
    (v_org_id, p_event_type, p_entity_kind, p_entity_id,
     coalesce(p_payload, '{}'::jsonb)
       || case when v_origin is null then '{}'::jsonb else jsonb_build_object('service_origin', v_origin) end,
     coalesce(p_metadata, '{}'::jsonb)
       || jsonb_build_object('emitted_at', extract(epoch from now())))
  returning id into v_event_id;

  return v_event_id;
end $$;

revoke execute on function public.emit_event(text, text, uuid, jsonb, jsonb, uuid) from public, anon;
grant  execute on function public.emit_event(text, text, uuid, jsonb, jsonb, uuid) to authenticated, service_role;
notify pgrst, 'reload schema';
