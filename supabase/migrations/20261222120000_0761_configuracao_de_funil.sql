-- manifest: Configuração de funil em UM salvamento atômico (fn_pipeline_apply_config, com revisão otimista, transferência de leads e exclusão de etapa), regras do agente entre funis e cópia de lead (crm_agent_stage_rules), execução idempotente (crm_agent_rule_executions), exigência de motivo de perda opcional por funil.
--
-- Por que existe (tela Configurações › Funis, v8):
--   * a tela agora edita um RASCUNHO e grava tudo de uma vez — etapas, ordem, funções,
--     motivos, vocabulário e regras do agente. Gravar em várias idas ao servidor deixaria
--     o funil pela metade quando uma falhasse; aqui é uma transação só.
--   * `agent_stage_hint` (0084) continua sendo a verdade de "mover dentro do MESMO funil"
--     — todo leitor antigo segue valendo. Só o que o hint não consegue dizer (mover para
--     OUTRO funil, ou COPIAR) mora em `crm_agent_stage_rules`.
--   * a cópia do lead precisa ser idempotente por evento lógico, e não pode deixar cópia
--     parcial: `fn_agent_copiar_lead` faz tudo numa transação, protegida por
--     `crm_agent_rule_executions` (único por organização + lead de origem + chave do evento).
--
-- Reversão: ver o fim do arquivo (comentário `-- REVERSÃO`).

-- ─── 1. Regras do agente além do hint ────────────────────────────────────────────────
create table if not exists public.crm_agent_stage_rules (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  pipeline_id      uuid not null,
  momento          text not null,
  acao             text not null,
  dest_pipeline_id uuid not null,
  dest_stage_id    uuid not null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint crm_agent_stage_rules_momento_check
    check (momento in ('new','contacted','qualifying','qualified','negotiating','won','lost')),
  constraint crm_agent_stage_rules_acao_check check (acao in ('move','copy')),
  constraint crm_agent_stage_rules_unico unique (pipeline_id, momento),
  -- Referência ÓRFÃ é impossível por construção: a origem some junto com a regra; destino
  -- (funil ou etapa) com regra apontando para ele NÃO pode ser apagado.
  constraint crm_agent_stage_rules_origem_fkey
    foreign key (organization_id, pipeline_id)
    references public.crm_pipelines (organization_id, id) on delete cascade,
  constraint crm_agent_stage_rules_dest_pipeline_fkey
    foreign key (organization_id, dest_pipeline_id)
    references public.crm_pipelines (organization_id, id) on delete restrict,
  constraint crm_agent_stage_rules_dest_stage_fkey
    foreign key (organization_id, dest_stage_id)
    references public.crm_stages (organization_id, id) on delete restrict
);

create index if not exists idx_crm_agent_stage_rules_dest_stage
  on public.crm_agent_stage_rules (dest_stage_id);
create index if not exists idx_crm_agent_stage_rules_dest_pipeline
  on public.crm_agent_stage_rules (dest_pipeline_id);

alter table public.crm_agent_stage_rules enable row level security;

drop policy if exists tenant_isolation_crm_agent_stage_rules_all on public.crm_agent_stage_rules;
create policy tenant_isolation_crm_agent_stage_rules_all on public.crm_agent_stage_rules
  for all
  using (organization_id in (select public.fn_user_org_ids()) or public.fn_is_platform_admin())
  with check (
    public.fn_is_platform_admin_full()
    or (organization_id in (select public.fn_user_org_ids())
        and public.fn_role_at_least(organization_id, 'manager'))
  );

drop trigger if exists trg_crm_agent_stage_rules_updated_at on public.crm_agent_stage_rules;
create trigger trg_crm_agent_stage_rules_updated_at
  before update on public.crm_agent_stage_rules
  for each row execute function public.fn_set_updated_at();

-- ─── 2. Execução idempotente (mover entre funis / copiar) ─────────────────────────────
create table if not exists public.crm_agent_rule_executions (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  source_lead_id   uuid not null references public.crm_leads(id) on delete cascade,
  momento          text not null,
  acao             text not null,
  event_key        text not null,
  result_lead_id   uuid references public.crm_leads(id) on delete set null,
  correlation_id   text,
  created_at       timestamptz not null default now(),
  constraint crm_agent_rule_executions_acao_check check (acao in ('move','copy')),
  constraint crm_agent_rule_executions_unico unique (organization_id, source_lead_id, momento, event_key)
);
alter table public.crm_agent_rule_executions enable row level security;
drop policy if exists tenant_isolation_crm_agent_rule_executions_all on public.crm_agent_rule_executions;
create policy tenant_isolation_crm_agent_rule_executions_all on public.crm_agent_rule_executions
  for select using (organization_id in (select public.fn_user_org_ids()) or public.fn_is_platform_admin());

-- A CÓPIA nasce ligada à origem — é o que impede cópia em cadeia e dá a "origem da cópia".
alter table public.crm_leads add column if not exists copiado_de_lead_id uuid
  references public.crm_leads(id) on delete set null;
comment on column public.crm_leads.copiado_de_lead_id is
  'Lead de origem quando este card nasceu de uma regra "Copiar lead" do agente (migration 0761). null = card normal.';

-- As tabelas novas entram no recorte de permissões e nas travas do modo somente leitura do suporte.
do $$
begin
  perform public.fn_aplicar_recorte_de_permissoes();
  perform public.fn_aplicar_travas_de_suporte();
end;
$$;

-- ─── 3. Revisão otimista do funil ────────────────────────────────────────────────────
create or replace function public.fn_pipeline_revision(p_pipeline uuid)
returns text
language sql
stable
set search_path = public, pg_temp
as $$
  select md5(
    coalesce(p.updated_at::text, '') || '|' ||
    coalesce((select string_agg(s.id::text || s.updated_at::text || s.is_archived::text, ',' order by s.id)
                from public.crm_stages s where s.pipeline_id = p.id), '') || '|' ||
    coalesce((select string_agg(r.id::text || r.updated_at::text, ',' order by r.momento)
                from public.crm_agent_stage_rules r where r.pipeline_id = p.id), '')
  )
  from public.crm_pipelines p where p.id = p_pipeline;
$$;
revoke execute on function public.fn_pipeline_revision(uuid) from public, anon;
grant execute on function public.fn_pipeline_revision(uuid) to authenticated, service_role;

-- ─── 4. O salvamento atômico ─────────────────────────────────────────────────────────
-- `security invoker`: a RLS do chamador (manager+, plano ativo) vale em cada escrita.
-- Erros de regra saem com SQLSTATE PT409 (conflito) / PT422 (regra), `message` em português
-- escrito para o dono da operação e `hint` com o código de máquina.
create or replace function public.fn_pipeline_apply_config(
  p_org uuid,
  p_pipeline uuid,
  p_payload jsonb,
  p_actor_kind text default 'user'
)
returns jsonb
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_pipe       public.crm_pipelines%rowtype;
  v_ids        jsonb := '{}'::jsonb;       -- id temporário -> uuid real
  v_item       jsonb;
  v_move       jsonb;
  v_rule       jsonb;
  v_id         uuid;
  v_from       uuid;
  v_dest_pipe  uuid;
  v_dest_stage uuid;
  v_dest_raw   text;
  v_esperado   integer;
  v_real       integer;
  v_pos        numeric := 0;
  v_base       numeric;
  v_n          integer;
  v_nome       text;
  v_hint       text;
  v_stage      public.crm_stages%rowtype;
  v_dest_row   public.crm_stages%rowtype;
  v_moved      integer := 0;
  v_total_mov  integer := 0;
  v_vocab      jsonb;
  v_settings   jsonb;
  v_ganhos     integer;
  v_perdas     integer;
  v_nomes      text[];
  v_dep        text;
  v_final_ids  uuid[] := '{}';
  v_removidas  uuid[] := '{}';
  v_ativas     uuid[] := '{}';
  v_momentos   text[] := array['new','contacted','qualifying','qualified','negotiating','won','lost'];
  v_m          text;
begin
  select * into v_pipe from public.crm_pipelines
   where id = p_pipeline and organization_id = p_org for update;
  if not found then
    raise exception using errcode = 'PT404', message = 'Funil não encontrado.', hint = 'funil_inexistente';
  end if;
  if v_pipe.is_archived then
    raise exception using errcode = 'PT422',
      message = 'Este funil está arquivado. Restaure-o para editar.', hint = 'funil_arquivado';
  end if;
  if public.fn_pipeline_revision(p_pipeline) is distinct from (p_payload ->> 'expected_revision') then
    raise exception using errcode = 'PT409',
      message = 'Este funil mudou enquanto você editava. Recarregue para ver a versão atual antes de salvar.',
      hint = 'revisao_antiga';
  end if;

  -- ── Validação do estado FINAL pedido ────────────────────────────────────────────
  if jsonb_typeof(p_payload -> 'stages') is distinct from 'array'
     or jsonb_array_length(p_payload -> 'stages') = 0 then
    raise exception using errcode = 'PT422', message = 'O funil precisa de ao menos uma etapa.', hint = 'sem_etapas';
  end if;

  select count(*) filter (where (e ->> 'is_won')::boolean and not coalesce((e ->> 'archived')::boolean, false)),
         count(*) filter (where (e ->> 'is_lost')::boolean and not coalesce((e ->> 'archived')::boolean, false))
    into v_ganhos, v_perdas
    from jsonb_array_elements(p_payload -> 'stages') e;
  if v_ganhos <> 1 or v_perdas <> 1 then
    raise exception using errcode = 'PT422',
      message = 'Cada funil precisa de exatamente uma etapa de ganho e uma de perda, ambas ativas.',
      hint = 'funcao_de_etapa';
  end if;

  -- nomes: não vazios e sem repetição entre as ativas
  select array_agg(lower(btrim(e ->> 'name'))) into v_nomes
    from jsonb_array_elements(p_payload -> 'stages') e
   where not coalesce((e ->> 'archived')::boolean, false);
  if exists (select 1 from unnest(v_nomes) n where n = '' or n is null) then
    raise exception using errcode = 'PT422', message = 'Toda etapa precisa de um nome.', hint = 'nome_vazio';
  end if;
  if (select count(*) from unnest(v_nomes)) <> (select count(distinct n) from unnest(v_nomes) n) then
    raise exception using errcode = 'PT422', message = 'Duas etapas ativas não podem ter o mesmo nome.', hint = 'nome_repetido';
  end if;

  -- ── Etapas existentes: toda etapa do funil ou está na lista ou está em `moves` ───
  for v_stage in select * from public.crm_stages where pipeline_id = p_pipeline and organization_id = p_org loop
    if not exists (select 1 from jsonb_array_elements(p_payload -> 'stages') e where e ->> 'id' = v_stage.id::text)
       and not exists (select 1 from jsonb_array_elements(coalesce(p_payload -> 'deletes', '[]'::jsonb)) e
                        where e ->> 'stage_id' = v_stage.id::text) then
      raise exception using errcode = 'PT409',
        message = 'Este funil ganhou etapas que a sua tela não conhecia. Recarregue antes de salvar.',
        hint = 'revisao_antiga';
    end if;
  end loop;

  -- 1) Zera os hints (serão regravados a partir das regras) e retira as funções que mudam.
  update public.crm_stages set agent_stage_hint = null
   where pipeline_id = p_pipeline and organization_id = p_org and agent_stage_hint is not null;

  for v_item in select * from jsonb_array_elements(p_payload -> 'stages') loop
    if v_item ->> 'id' is not null then
      update public.crm_stages s set
             is_won  = case when s.is_won  and not (v_item ->> 'is_won')::boolean  then false else s.is_won  end,
             is_lost = case when s.is_lost and not (v_item ->> 'is_lost')::boolean then false else s.is_lost end
       where s.id = (v_item ->> 'id')::uuid and s.pipeline_id = p_pipeline and s.organization_id = p_org;
    end if;
  end loop;
  -- etapas que serão removidas perdem a função (a validação acima já garante o par ativo)
  update public.crm_stages s set is_won = false, is_lost = false
   where s.pipeline_id = p_pipeline and s.organization_id = p_org
     and exists (select 1 from jsonb_array_elements(coalesce(p_payload -> 'deletes', '[]'::jsonb)) e
                  where e ->> 'stage_id' = s.id::text);

  -- 2) Cria as etapas novas (id temporário) — ainda no fim; a posição final vem no passo 3.
  for v_item in select * from jsonb_array_elements(p_payload -> 'stages') loop
    if v_item ->> 'id' is null then
      v_id := gen_random_uuid();
      insert into public.crm_stages (id, organization_id, pipeline_id, name, slug, color, position, is_archived,
                                     win_probability, expected_duration_hours, avisar_na_central,
                                     last_change_actor_kind, last_change_at)
      values (v_id, p_org, p_pipeline, btrim(v_item ->> 'name'), v_item ->> 'slug', nullif(v_item ->> 'color', ''),
              100000 + v_pos, coalesce((v_item ->> 'archived')::boolean, false),
              (v_item ->> 'win_probability')::smallint, (v_item ->> 'expected_duration_hours')::numeric,
              coalesce((v_item ->> 'avisar_na_central')::boolean, false), p_actor_kind, now());
      v_ids := v_ids || jsonb_build_object(v_item ->> 'temp_id', v_id::text);
    end if;
    v_pos := v_pos + 1;
  end loop;

  -- 3) Atualiza as existentes (campos, posição, função) — posição = índice da lista.
  v_pos := 0;
  for v_item in select * from jsonb_array_elements(p_payload -> 'stages') loop
    v_id := coalesce((v_item ->> 'id')::uuid, (v_ids ->> (v_item ->> 'temp_id'))::uuid);
    update public.crm_stages s set
           name = btrim(v_item ->> 'name'),
           color = nullif(v_item ->> 'color', ''),
           position = (v_pos + 1) * 1000,
           win_probability = case when (v_item ->> 'is_won')::boolean then null
                                  when (v_item ->> 'is_lost')::boolean then null
                                  else (v_item ->> 'win_probability')::smallint end,
           expected_duration_hours = (v_item ->> 'expected_duration_hours')::numeric,
           avisar_na_central = coalesce((v_item ->> 'avisar_na_central')::boolean, false),
           is_won = (v_item ->> 'is_won')::boolean,
           is_lost = (v_item ->> 'is_lost')::boolean,
           is_archived = false,   -- arquivar acontece depois da transferência dos leads
           last_change_actor_kind = p_actor_kind,
           last_change_at = now()
     where s.id = v_id and s.pipeline_id = p_pipeline and s.organization_id = p_org
       and (s.name, s.color, s.position, s.win_probability, s.expected_duration_hours, s.avisar_na_central,
            s.is_won, s.is_lost, s.is_archived)
           is distinct from
           (btrim(v_item ->> 'name'), nullif(v_item ->> 'color', ''), ((v_pos + 1) * 1000)::numeric,
            case when (v_item ->> 'is_won')::boolean or (v_item ->> 'is_lost')::boolean then null
                 else (v_item ->> 'win_probability')::smallint end,
            (v_item ->> 'expected_duration_hours')::numeric,
            coalesce((v_item ->> 'avisar_na_central')::boolean, false),
            (v_item ->> 'is_won')::boolean, (v_item ->> 'is_lost')::boolean, false);
    if not found and not exists (select 1 from public.crm_stages where id = v_id and pipeline_id = p_pipeline) then
      raise exception using errcode = 'PT422', message = 'Uma das etapas não pertence a este funil.', hint = 'etapa_alheia';
    end if;
    if not coalesce((v_item ->> 'archived')::boolean, false) then
      v_ativas := v_ativas || v_id;
    end if;
    v_final_ids := v_final_ids || v_id;
    v_pos := v_pos + 1;
  end loop;

  -- 4) Transferência de leads (arquivar OU excluir etapa) — antes de arquivar/apagar.
  for v_move in select * from jsonb_array_elements(coalesce(p_payload -> 'moves', '[]'::jsonb)) loop
    v_from := (v_move ->> 'stage_id')::uuid;
    if not exists (select 1 from public.crm_stages where id = v_from and pipeline_id = p_pipeline and organization_id = p_org) then
      raise exception using errcode = 'PT422', message = 'A etapa de origem da transferência não pertence a este funil.', hint = 'etapa_alheia';
    end if;
    select count(*) into v_real from public.crm_leads where organization_id = p_org and stage_id = v_from;
    v_esperado := coalesce((v_move ->> 'expected_leads')::integer, 0);
    if v_real <> v_esperado then
      raise exception using errcode = 'PT409',
        message = format('A etapa tinha %s leads quando você abriu a tela e agora tem %s. Confira de novo antes de salvar.', v_esperado, v_real),
        hint = 'leads_mudaram';
    end if;
    if v_real = 0 then continue; end if;

    v_dest_pipe := (v_move ->> 'dest_pipeline_id')::uuid;
    v_dest_raw  := v_move ->> 'dest_stage_id';
    v_dest_stage := coalesce(case when v_dest_raw ~* '^[0-9a-f-]{36}$' then v_dest_raw::uuid end,
                             (v_ids ->> v_dest_raw)::uuid);
    select * into v_dest_row from public.crm_stages
     where id = v_dest_stage and pipeline_id = v_dest_pipe and organization_id = p_org;
    if not found or v_dest_row.id = v_from or v_dest_row.id <> all (v_ativas || (
         select coalesce(array_agg(id), '{}') from public.crm_stages
          where pipeline_id = v_dest_pipe and v_dest_pipe <> p_pipeline and not is_archived)) then
      raise exception using errcode = 'PT422',
        message = 'Escolha uma etapa de destino ativa para os leads transferidos.', hint = 'destino_invalido';
    end if;
    if exists (select 1 from public.crm_pipelines where id = v_dest_pipe and (is_archived or organization_id <> p_org)) then
      raise exception using errcode = 'PT422', message = 'O funil de destino está arquivado.', hint = 'destino_invalido';
    end if;

    select coalesce(max(position_in_stage), 0) into v_base from public.crm_leads where stage_id = v_dest_stage;
    with ordem as (
      select id, row_number() over (order by position_in_stage, created_at, id) rn
        from public.crm_leads where organization_id = p_org and stage_id = v_from
    ), mov as (
      update public.crm_leads l
         set pipeline_id = v_dest_pipe, stage_id = v_dest_stage,
             position_in_stage = v_base + ordem.rn * 1000
        from ordem where l.id = ordem.id
      returning l.id, l.contact_id
    )
    insert into public.crm_lead_activities (organization_id, lead_id, contact_id, source_module, source_id, type,
                                            payload, reason, actor_kind, performed_at)
    select p_org, m.id, m.contact_id, 'crm', m.id, 'stage_changed',
           jsonb_build_object('de', v_from, 'para', v_dest_stage, 'origem', 'configuracao_do_funil'),
           format('Movido de «%s» para «%s» ao reorganizar o funil',
                  (select name from public.crm_stages where id = v_from), v_dest_row.name),
           case when p_actor_kind = 'ai' then 'system' else p_actor_kind end, now()
      from mov m;
    get diagnostics v_n = row_count;
    v_total_mov := v_total_mov + v_n;
  end loop;

  -- 5) Arquiva as etapas pedidas (já sem leads) e apaga as excluídas.
  for v_item in select * from jsonb_array_elements(p_payload -> 'stages') loop
    if coalesce((v_item ->> 'archived')::boolean, false) then
      v_id := coalesce((v_item ->> 'id')::uuid, (v_ids ->> (v_item ->> 'temp_id'))::uuid);
      if exists (select 1 from public.crm_leads where stage_id = v_id) then
        raise exception using errcode = 'PT422',
          message = format('A etapa «%s» ainda tem leads. Escolha para onde eles vão antes de arquivá-la.', v_item ->> 'name'),
          hint = 'etapa_com_leads';
      end if;
      select string_agg(distinct p.name, ', ') into v_dep
        from public.crm_agent_stage_rules r join public.crm_pipelines p on p.id = r.pipeline_id
       where r.dest_stage_id = v_id and r.pipeline_id <> p_pipeline;
      if v_dep is not null then
        raise exception using errcode = 'PT409',
          message = format('A etapa «%s» é destino de regras do agente em: %s. Revise essas regras antes.', v_item ->> 'name', v_dep),
          hint = 'regra_externa';
      end if;
      update public.crm_stages set is_archived = true, agent_stage_hint = null, last_change_actor_kind = p_actor_kind, last_change_at = now()
       where id = v_id and not is_archived;
    end if;
  end loop;

  for v_item in select * from jsonb_array_elements(coalesce(p_payload -> 'deletes', '[]'::jsonb)) loop
    v_id := (v_item ->> 'stage_id')::uuid;
    select * into v_stage from public.crm_stages where id = v_id and pipeline_id = p_pipeline and organization_id = p_org;
    if not found then
      raise exception using errcode = 'PT422', message = 'A etapa a excluir não pertence a este funil.', hint = 'etapa_alheia';
    end if;
    if exists (select 1 from public.crm_leads where stage_id = v_id) then
      raise exception using errcode = 'PT422',
        message = format('A etapa «%s» ainda tem leads e não pode ser excluída.', v_stage.name), hint = 'etapa_com_leads';
    end if;
    select string_agg(distinct p.name, ', ') into v_dep
      from public.crm_agent_stage_rules r join public.crm_pipelines p on p.id = r.pipeline_id
     where r.dest_stage_id = v_id and r.pipeline_id <> p_pipeline;
    if v_dep is not null then
      raise exception using errcode = 'PT409',
        message = format('A etapa «%s» é destino de regras do agente em: %s. Revise essas regras antes de excluí-la.', v_stage.name, v_dep),
        hint = 'regra_externa';
    end if;
    -- Dependências que apagariam OUTRA coisa em cascata: bloqueia e explica.
    select concat_ws(', ',
             case when exists (select 1 from public.webhook_sources w where w.default_stage_id = v_id) then 'entradas automáticas (webhooks)' end,
             case when exists (select 1 from public.meta_ads_conversion_rules w where w.stage_id = v_id)
                    or exists (select 1 from public.google_ads_conversion_rules w where w.stage_id = v_id) then 'regras de conversão de anúncios' end,
             case when exists (select 1 from public.campaigns w where w.stage_id = v_id) then 'campanhas' end,
             case when exists (select 1 from public.ai_router_members w where w.stage_id = v_id) then 'roteadores de IA' end)
      into v_dep;
    if v_dep <> '' then
      raise exception using errcode = 'PT409',
        message = format('A etapa «%s» é usada por %s. Troque o destino nesses lugares antes de excluí-la.', v_stage.name, v_dep),
        hint = 'dependencia';
    end if;
    delete from public.crm_stages where id = v_id;
    v_removidas := v_removidas || v_id;
  end loop;

  -- 6) Vocabulário, motivos e exigências do funil.
  if p_payload ? 'pipeline' then
    v_vocab := coalesce(v_pipe.vocabulary, '{}'::jsonb)
               || jsonb_strip_nulls(jsonb_build_object(
                    'won',  nullif(btrim(p_payload #>> '{pipeline,vocabulary_won}'), ''),
                    'lost', nullif(btrim(p_payload #>> '{pipeline,vocabulary_lost}'), '')));
    v_settings := coalesce(v_pipe.settings, '{}'::jsonb)
                  || jsonb_build_object(
                       'won_reasons', coalesce(p_payload #> '{pipeline,won_reasons}', '[]'::jsonb),
                       'lost_reasons', coalesce(p_payload #> '{pipeline,lost_reasons}', '[]'::jsonb),
                       'won_reason_required', coalesce((p_payload #>> '{pipeline,won_reason_required}')::boolean, false),
                       'lost_reason_required', coalesce((p_payload #>> '{pipeline,lost_reason_required}')::boolean, true));
    update public.crm_pipelines set vocabulary = v_vocab, settings = v_settings where id = p_pipeline;
  end if;

  -- 7) Regras do agente — substituição TOTAL dos sete momentos.
  if p_payload ? 'rules' then
    delete from public.crm_agent_stage_rules where pipeline_id = p_pipeline and organization_id = p_org;
    foreach v_m in array v_momentos loop
      select e into v_rule from jsonb_array_elements(p_payload -> 'rules') e where e ->> 'momento' = v_m limit 1;
      if v_rule is null then
        raise exception using errcode = 'PT422', message = 'Faltou a regra de um momento do atendimento.', hint = 'regras_incompletas';
      end if;
      if coalesce(v_rule ->> 'acao', 'none') = 'none' then continue; end if;
      v_dest_pipe := (v_rule ->> 'dest_pipeline_id')::uuid;
      v_dest_raw  := v_rule ->> 'dest_stage_id';
      v_dest_stage := coalesce(case when v_dest_raw ~* '^[0-9a-f-]{36}$' then v_dest_raw::uuid end,
                               (v_ids ->> v_dest_raw)::uuid);
      select * into v_dest_row from public.crm_stages
       where id = v_dest_stage and pipeline_id = v_dest_pipe and organization_id = p_org and not is_archived;
      if not found or not exists (select 1 from public.crm_pipelines where id = v_dest_pipe and organization_id = p_org and not is_archived) then
        raise exception using errcode = 'PT422',
          message = format('Escolha funil e etapa de destino válidos para o momento «%s».', v_m), hint = 'regra_incompleta';
      end if;
      if (v_rule ->> 'acao') = 'move' and v_dest_pipe = p_pipeline then
        -- mover dentro do MESMO funil continua sendo o hint (0084)
        if (v_m = 'won') <> v_dest_row.is_won or (v_m = 'lost') <> v_dest_row.is_lost then
          raise exception using errcode = 'PT422',
            message = format('Neste funil, o momento «%s» só pode levar o card para %s.', v_m,
                             case v_m when 'won' then 'a etapa de ganho' when 'lost' then 'a etapa de perda'
                                      else 'uma etapa que não fecha o lead' end),
            hint = 'regra_incoerente';
        end if;
        if exists (select 1 from public.crm_stages where id = v_dest_stage and agent_stage_hint is not null) then
          raise exception using errcode = 'PT422',
            message = format('A etapa «%s» já é destino de outro momento do atendimento.', v_dest_row.name), hint = 'regra_repetida';
        end if;
        update public.crm_stages set agent_stage_hint = v_m where id = v_dest_stage;
      else
        insert into public.crm_agent_stage_rules (organization_id, pipeline_id, momento, acao, dest_pipeline_id, dest_stage_id)
        values (p_org, p_pipeline, v_m, v_rule ->> 'acao', v_dest_pipe, v_dest_stage);
      end if;
    end loop;
  end if;

  -- 8) O funil continua com os dois papéis, e nenhuma regra externa ficou órfã.
  if (select count(*) from public.crm_stages where pipeline_id = p_pipeline and is_won and not is_archived) <> 1
     or (select count(*) from public.crm_stages where pipeline_id = p_pipeline and is_lost and not is_archived) <> 1 then
    raise exception using errcode = 'PT422', message = 'Cada funil precisa de uma etapa de ganho e uma de perda.', hint = 'funcao_de_etapa';
  end if;

  update public.crm_pipelines set updated_at = now() where id = p_pipeline;

  return jsonb_build_object(
    'revision', public.fn_pipeline_revision(p_pipeline),
    'ids', v_ids,
    'leads_transferidos', v_total_mov,
    'etapas_excluidas', to_jsonb(v_removidas));
end;
$$;
revoke execute on function public.fn_pipeline_apply_config(uuid, uuid, jsonb, text) from public, anon;
grant execute on function public.fn_pipeline_apply_config(uuid, uuid, jsonb, text) to authenticated, service_role;

-- ─── 5. Cópia idempotente de lead (regra "Copiar lead" do agente) ─────────────────────
-- Roda com a chave de serviço (worker do agente): sem GRANT para authenticated.
create or replace function public.fn_agent_copiar_lead(
  p_org uuid,
  p_lead uuid,
  p_momento text,
  p_event_key text,
  p_dest_stage uuid,
  p_correlation text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_src   public.crm_leads%rowtype;
  v_dest  public.crm_stages%rowtype;
  v_novo  uuid := gen_random_uuid();
  v_prev  uuid;
  v_base  numeric;
begin
  select * into v_src from public.crm_leads where id = p_lead and organization_id = p_org;
  if not found then
    return jsonb_build_object('copiado', false, 'motivo', 'lead_inexistente');
  end if;
  -- trava por (lead, momento): duas entregas simultâneas do mesmo evento se serializam aqui
  perform pg_advisory_xact_lock(hashtextextended(p_lead::text || ':' || p_momento, 2286));
  select result_lead_id into v_prev from public.crm_agent_rule_executions
   where organization_id = p_org and source_lead_id = p_lead and momento = p_momento and event_key = p_event_key;
  if found then
    return jsonb_build_object('copiado', false, 'motivo', 'ja_executado', 'lead_id', v_prev);
  end if;

  select s.* into v_dest from public.crm_stages s
    join public.crm_pipelines p on p.id = s.pipeline_id
   where s.id = p_dest_stage and s.organization_id = p_org and not s.is_archived and not p.is_archived;
  if not found then
    return jsonb_build_object('copiado', false, 'motivo', 'destino_indisponivel');
  end if;
  -- não copia cópia em cadeia nem sobre o mesmo card
  if v_src.copiado_de_lead_id is not null then
    return jsonb_build_object('copiado', false, 'motivo', 'copia_de_copia');
  end if;

  select coalesce(max(position_in_stage), 0) + 1000 into v_base from public.crm_leads where stage_id = p_dest_stage;

  insert into public.crm_leads (id, organization_id, pipeline_id, stage_id, contact_id, title, description,
                                position_in_stage, value_cents, currency, owner_user_id, owner_kind, owner_agent_id,
                                assigned_at, expected_close_date, source, source_metadata, custom_fields, tags,
                                created_by_user_id, copiado_de_lead_id)
  values (v_novo, p_org, v_dest.pipeline_id, p_dest_stage, v_src.contact_id, v_src.title, v_src.description,
          v_base, v_src.value_cents, v_src.currency, v_src.owner_user_id, v_src.owner_kind, v_src.owner_agent_id,
          v_src.assigned_at, v_src.expected_close_date, v_src.source, v_src.source_metadata, v_src.custom_fields,
          v_src.tags, v_src.created_by_user_id, p_lead);

  insert into public.crm_lead_products (organization_id, lead_id, product_id, nome, quantidade, preco_unitario_cents, desconto_cents)
  select organization_id, v_novo, product_id, nome, quantidade, preco_unitario_cents, desconto_cents
    from public.crm_lead_products where lead_id = p_lead;
  -- o gatilho de produtos recalcula o valor; o ajuste manual do original prevalece
  update public.crm_leads set value_cents = v_src.value_cents where id = v_novo;

  insert into public.crm_lead_activities (organization_id, lead_id, contact_id, source_module, source_id, type, payload, reason, actor_kind)
  values (p_org, v_novo, v_src.contact_id, 'crm', v_novo, 'lead_created',
          jsonb_build_object('copiado_de', p_lead, 'momento', p_momento, 'correlacao', p_correlation),
          format('Cópia do lead «%s» criada pela regra do agente (%s)', v_src.title, p_momento), 'system'),
         (p_org, p_lead, v_src.contact_id, 'crm', p_lead, 'note',
          jsonb_build_object('copia', v_novo, 'momento', p_momento, 'correlacao', p_correlation),
          format('Uma cópia deste lead foi criada em «%s» pela regra do agente (%s)', v_dest.name, p_momento), 'system');

  insert into public.crm_agent_rule_executions (organization_id, source_lead_id, momento, acao, event_key, result_lead_id, correlation_id)
  values (p_org, p_lead, p_momento, 'copy', p_event_key, v_novo, p_correlation);

  return jsonb_build_object('copiado', true, 'lead_id', v_novo, 'stage_name', v_dest.name);
end;
$$;
revoke execute on function public.fn_agent_copiar_lead(uuid, uuid, text, text, uuid, text) from public, anon, authenticated;
grant execute on function public.fn_agent_copiar_lead(uuid, uuid, text, text, uuid, text) to service_role;

-- ─── 6. Motivo de perda OPCIONAL por funil ───────────────────────────────────────────
-- Padrão: obrigatório (é o que o produto sempre fez). `settings.lost_reason_required = false`
-- desliga a exigência SÓ naquele funil; motivo informado continua validado contra a lista.
alter table public.crm_leads drop constraint if exists crm_leads_lost_reason_required;

create or replace function public.fn_validate_lost_reason_required()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_canonical text[] := array['requested_by_customer','price','no_response','product_unavailable',
                              'cancelled_by_store','cancelled_by_customer','payment_failed','other',
                              'moved_to_another_pipeline','opted_out_of_messages'];
  v_pipeline_extra text[];
  v_exige boolean := true;
begin
  if new.status = 'lost' then
    select coalesce((settings ->> 'lost_reason_required')::boolean, true) into v_exige
      from public.crm_pipelines where id = new.pipeline_id;
    if new.lost_reason is null or length(new.lost_reason) = 0 then
      if v_exige then
        raise exception 'lost_reason_required' using errcode = '22023';
      end if;
      return new;
    end if;
    select coalesce(
      array(
        select case when jsonb_typeof(e) = 'object'
                    then nullif(e ->> 'label', '')
                    else nullif(e #>> '{}', '') end
          from jsonb_array_elements(settings -> 'lost_reasons') as t(e)
      ), '{}'::text[]
    ) into v_pipeline_extra
    from public.crm_pipelines where id = new.pipeline_id;
    if not (new.lost_reason = any (v_canonical) or new.lost_reason = any (v_pipeline_extra)) then
      raise exception 'lost_reason_invalid: %', new.lost_reason using errcode = '22023';
    end if;
  end if;
  return new;
end$$;

-- Quem defendia «perder exige motivo» no banco era a CHECK que saiu acima; agora é este gatilho, e ele
-- também ouve a TROCA DE ETAPA: `fn_crm_lead_close_on_stage` muda o status DENTRO do gatilho, e um UPDATE
-- que lista só `stage_id` não dispara um gatilho declarado só para status/lost_reason.
drop trigger if exists trg_validate_lost_reason_required on public.crm_leads;
create trigger trg_validate_lost_reason_required
  before insert or update of status, lost_reason, stage_id on public.crm_leads
  for each row execute function public.fn_validate_lost_reason_required();

-- REVERSÃO: drop function fn_agent_copiar_lead, -- fn_pipeline_apply_config, fn_pipeline_revision; drop table crm_agent_rule_executions e
-- crm_agent_stage_rules; alter table crm_leads drop column copiado_de_lead_id; recriar a CHECK
-- crm_leads_lost_reason_required (status <> 'lost' or lost_reason não vazio) e a versão anterior
-- de fn_validate_lost_reason_required (0420/baseline).
