-- 0733 — fim das chaves próprias de IA (BYOK): a chave e o modelo são da instalação.
-- manifest: apaga ai_provider_credentials e ai_purpose_bindings (a contagem vai antes para api_audit_log, ação ai.byok_removed, que também marca que a limpeza já rodou: reaplicar não apaga nada), tira a escrita de anon/authenticated nas duas tabelas, desliga o módulo login_codex, publica agente sem exigir credencial nem modelo do catálogo e reenfileira a base de conhecimento indexada com outro modelo de embedding.

-- A limpeza roda UMA vez. O update.sh reaplica o baseline, e a linha de
-- auditoria é o que diz que ela já aconteceu.
do $$
declare
  v_credenciais integer;
  v_escolhas integer;
begin
  if exists (select 1 from public.api_audit_log where action = 'ai.byok_removed') then
    return;
  end if;

  select count(*) into v_credenciais from public.ai_provider_credentials;
  select count(*) into v_escolhas from public.ai_purpose_bindings;

  insert into public.api_audit_log (action, resource_type, metadata)
  values (
    'ai.byok_removed',
    'platform',
    jsonb_build_object('ai_provider_credentials', v_credenciais, 'ai_purpose_bindings', v_escolhas)
  );

  -- Versão publicada é imutável, e a FK da credencial é RESTRICT: o gatilho sai
  -- só para soltar o ponteiro. provider/model ficam, como histórico.
  alter table public.ai_agent_versions disable trigger trg_ai_agent_versions_content_immutable;
  update public.ai_agent_versions set credential_id = null where credential_id is not null;
  alter table public.ai_agent_versions enable trigger trg_ai_agent_versions_content_immutable;

  delete from public.ai_purpose_bindings;
  delete from public.ai_provider_credentials;

  -- Base indexada com outro modelo (o antigo caminho do Google): a busca já não
  -- a enxergaria. Vai para a fila do indexador em vez de sumir calada.
  perform public.emit_event(
    p_event_type => 'knowledge_source.updated',
    p_entity_kind => 'ai_knowledge_source',
    p_entity_id => s.id,
    p_payload => jsonb_build_object(
      'knowledge_source_id', s.id,
      'agent_id', s.agent_id,
      'source_type', s.source_type,
      'triggered_by', 'migration_0733'
    ),
    p_organization_id => s.organization_id
  )
  from public.ai_knowledge_sources s
  join public.ai_knowledge_versions v on v.id = s.active_kb_version_id
  where s.status <> 'archived'
    and v.embedding_model <> 'openai/text-embedding-3-small';

  update public.organizations
     set settings = settings #- '{base_de_conhecimento,familia}'
   where settings #> '{base_de_conhecimento,familia}' is not null;
end $$;

revoke insert, update, delete, truncate on public.ai_provider_credentials from anon, authenticated;
revoke insert, update, delete, truncate on public.ai_purpose_bindings from anon, authenticated;

-- Num banco novo platform_config ainda não existe neste ponto do baseline.
do $$
begin
  if to_regclass('public.platform_config') is not null then
    update public.platform_config
       set valor = 'desligado'
     where chave = 'MODULO_LOGIN_CODEX' and valor is distinct from 'desligado';
  end if;
end $$;

-- Publicar não confere mais credencial da empresa nem catálogo de modelos: quem
-- confere a chave da instalação é o servidor (lib/ai/agents/publish.ts). A
-- assinatura fica igual para as duas sobrecargas que repassam para cá.
create or replace function public.fn_publish_ai_agent_version(
  p_org_id uuid,
  p_agent_id uuid,
  p_version_id uuid,
  p_platform_credential_verified boolean,
  p_expected_provenance text
)
returns table (
  agent_id uuid,
  version_id uuid,
  previous_version_id uuid,
  published_at timestamptz
)
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_agent record;
  v_version record;
  v_session record;
  v_previous_version_id uuid;
  v_published_at timestamptz := now();
begin
  select a.id, a.organization_id, a.published_version_id, a.archived_at
    into v_agent
  from public.ai_agents a
  where a.id = p_agent_id
  for update;

  if not found then
    raise exception 'agent_not_found' using errcode = 'P0001';
  end if;
  if v_agent.organization_id <> p_org_id then
    raise exception 'agent_not_found' using errcode = 'P0001';
  end if;
  if v_agent.archived_at is not null then
    raise exception 'agent_archived' using errcode = 'P0001';
  end if;

  select v.id, v.organization_id, v.agent_id, v.status, v.channel_session_id, v.provisioning_origin
    into v_version
  from public.ai_agent_versions v
  where v.id = p_version_id
  for update;

  if not found then
    raise exception 'version_not_found' using errcode = 'P0001';
  end if;
  if v_version.agent_id <> p_agent_id or v_version.organization_id <> p_org_id then
    raise exception 'version_not_found' using errcode = 'P0001';
  end if;
  if p_expected_provenance is not null and (
    p_expected_provenance not in('onboarding','legacy_reconciliation') or
    v_version.provisioning_origin is distinct from p_expected_provenance or
    (select count(*) from public.ai_agent_versions own_version where own_version.organization_id=p_org_id and own_version.agent_id=p_agent_id)<>1
  ) then raise exception 'existing_version_requires_review' using errcode='P0001';end if;
  if v_version.status not in ('draft', 'superseded') then
    raise exception 'version_invalid_state' using errcode = 'P0001';
  end if;

  select s.id, s.organization_id, s.status
    into v_session
  from public.channel_sessions s
  where s.id = v_version.channel_session_id;

  if not found or v_session.organization_id <> p_org_id then
    raise exception 'channel_session_not_found' using errcode = 'P0001';
  end if;
  if v_session.status <> 'WORKING' then
    raise exception 'channel_session_offline' using errcode = 'P0001';
  end if;

  v_previous_version_id := v_agent.published_version_id;

  if v_previous_version_id is not null and v_previous_version_id <> p_version_id then
    update public.ai_agent_versions
       set status = 'superseded', superseded_at = v_published_at
     where id = v_previous_version_id;
  end if;

  update public.ai_agent_versions
     set status = 'published',
         published_at = v_published_at,
         superseded_at = null
   where id = p_version_id;

  update public.ai_agents
     set published_version_id = p_version_id,
         updated_at = v_published_at
   where id = p_agent_id;

  return query
    select p_agent_id, p_version_id, v_previous_version_id, v_published_at;
end;
$$;

revoke execute on function public.fn_publish_ai_agent_version(uuid,uuid,uuid,boolean,text) from public,anon,authenticated;
grant execute on function public.fn_publish_ai_agent_version(uuid,uuid,uuid,boolean,text) to service_role;
