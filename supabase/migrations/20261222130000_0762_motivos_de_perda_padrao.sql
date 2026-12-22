-- manifest: Todo funil nasce exigindo motivo de perda e com 6 motivos genéricos pré-cadastrados (gatilho em crm_pipelines + backfill); corrige da 0761 o gatilho do motivo (não revalida card já perdido), as policies por comando das regras do agente e a trilha de execuções só do servidor.
--
-- Por que existe: a 0761 deixou a exigência de motivo de perda DESLIGÁVEL por funil
-- (`settings.lost_reason_required`). O padrão do produto continua sendo EXIGIR — e agora quem
-- exige encontra uma lista pronta para escolher, em vez de uma lista vazia que obriga a
-- cadastrar motivos antes da primeira perda.
--
--   * funil NOVO (por qualquer caminho: API, onboarding, `fn_seed_default_pipeline_for_org`):
--     o gatilho BEFORE INSERT preenche `lost_reasons` quando a lista vem vazia/ausente e grava
--     `lost_reason_required = true` quando a chave não veio. Quem já manda lista própria ou o
--     booleano explícito (inclusive `false`) NÃO é tocado.
--   * funil EXISTENTE com `lost_reasons` vazio ou ausente: recebe a mesma lista (backfill). Funil
--     que já tem lista não muda, e `lost_reason_required` existente nunca é sobrescrito.
--
-- Os rótulos NÃO repetem os canônicos do produto ("Preço", "Sem resposta do cliente"…): o diálogo
-- de perda oferece canônicos ∪ cadastrados, e repetir o texto mostraria o mesmo motivo duas vezes.
-- As categorias são as do produto (`CATEGORIAS_DE_PERDA`).
--
-- Idempotente. Reversão: `drop trigger trg_crm_pipelines_motivos_de_perda_padrao on public.crm_pipelines;
-- drop function public.fn_pipeline_motivos_de_perda_padrao();` (a lista já gravada é dado do funil).

create or replace function public.fn_pipeline_motivos_de_perda_padrao()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_lista constant jsonb := jsonb_build_array(
    jsonb_build_object('label', 'Preço acima do orçamento', 'categoria', 'Cliente'),
    jsonb_build_object('label', 'Escolheu a concorrência',  'categoria', 'Concorrência'),
    jsonb_build_object('label', 'Sem interesse no momento', 'categoria', 'Cliente'),
    jsonb_build_object('label', 'Fora do perfil',           'categoria', 'Mérito'),
    jsonb_build_object('label', 'Sem retorno após contato', 'categoria', 'Ausência'),
    jsonb_build_object('label', 'Adiou a decisão',          'categoria', 'Cliente')
  );
begin
  new.settings := coalesce(new.settings, '{}'::jsonb);
  if jsonb_typeof(new.settings -> 'lost_reasons') is distinct from 'array'
     or jsonb_array_length(new.settings -> 'lost_reasons') = 0 then
    new.settings := new.settings || jsonb_build_object('lost_reasons', v_lista);
  end if;
  if not (new.settings ? 'lost_reason_required') then
    new.settings := new.settings || jsonb_build_object('lost_reason_required', true);
  end if;
  return new;
end$$;

revoke execute on function public.fn_pipeline_motivos_de_perda_padrao() from public, anon, authenticated;

drop trigger if exists trg_crm_pipelines_motivos_de_perda_padrao on public.crm_pipelines;
create trigger trg_crm_pipelines_motivos_de_perda_padrao
  before insert on public.crm_pipelines
  for each row execute function public.fn_pipeline_motivos_de_perda_padrao();

-- Backfill: só funis sem lista. `lost_reason_required` que já existe fica como está.
update public.crm_pipelines p
   set settings = p.settings || jsonb_build_object('lost_reasons', (
         select jsonb_build_array(
           jsonb_build_object('label', 'Preço acima do orçamento', 'categoria', 'Cliente'),
           jsonb_build_object('label', 'Escolheu a concorrência',  'categoria', 'Concorrência'),
           jsonb_build_object('label', 'Sem interesse no momento', 'categoria', 'Cliente'),
           jsonb_build_object('label', 'Fora do perfil',           'categoria', 'Mérito'),
           jsonb_build_object('label', 'Sem retorno após contato', 'categoria', 'Ausência'),
           jsonb_build_object('label', 'Adiou a decisão',          'categoria', 'Cliente'))))
 where jsonb_typeof(p.settings -> 'lost_reasons') is distinct from 'array'
    or jsonb_array_length(p.settings -> 'lost_reasons') = 0;

update public.crm_pipelines p
   set settings = p.settings || jsonb_build_object('lost_reason_required', true)
 where not (p.settings ? 'lost_reason_required');

-- ─── Correções da 0761 que as invariantes amplas apontaram ─────────────────────────────────
-- (a) A 0761 pôs a troca de etapa na lista de colunas do gatilho do motivo de perda. Isso fazia reordenar ou
--     mover em lote um card JÁ perdido revalidar o motivo gravado — e um motivo aposentado da lista do
--     funil (o dono o tirou depois de usado) passava a recusar o movimento (22023). Aqui são dois gatilhos:
--     o original (status/motivo — valida sempre que alguém ESCREVE o motivo) e um da troca de etapa, que só
--     age na TRANSIÇÃO para perdido (a etapa de perda fecha o negócio dentro de fn_crm_lead_close_on_stage).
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
    -- Disparo pela TROCA DE ETAPA (sem a coluna do motivo na escrita): só a transição para perdido conta.
    -- Card que já estava perdido e foi reordenado/movido em lote NÃO revalida o motivo gravado — um motivo
    -- aposentado da lista do funil não pode travar o card. Quem ESCREVE a coluna do motivo é sempre validado.
    if tg_argv[0] = 'etapa' and old.status = 'lost' then
      return new;
    end if;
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

drop trigger if exists trg_validate_lost_reason_required on public.crm_leads;
create trigger trg_validate_lost_reason_required
  before insert or update of status, lost_reason on public.crm_leads
  for each row execute function public.fn_validate_lost_reason_required();

drop trigger if exists trg_validate_lost_reason_required_etapa on public.crm_leads;
create trigger trg_validate_lost_reason_required_etapa
  before update of stage_id on public.crm_leads
  for each row execute function public.fn_validate_lost_reason_required('etapa');

-- (b) As regras do agente: leitura para o time (e para o super-admin de plataforma, só leitura), escrita só
--     para gerente+ — e por COMANDO. A policy única `for all` da 0761 deixava o DELETE valer só pelo
--     `using` (qualquer membro da organização), e citava a função pura do super-admin numa policy de escrita.
drop policy if exists tenant_isolation_crm_agent_stage_rules_all on public.crm_agent_stage_rules;
drop policy if exists tenant_isolation_crm_agent_stage_rules_select on public.crm_agent_stage_rules;
create policy tenant_isolation_crm_agent_stage_rules_select on public.crm_agent_stage_rules
  for select
  using (organization_id in (select public.fn_user_org_ids()) or public.fn_is_platform_admin());

drop policy if exists crm_agent_stage_rules_manager_insert on public.crm_agent_stage_rules;
create policy crm_agent_stage_rules_manager_insert on public.crm_agent_stage_rules
  for insert
  with check (public.fn_is_platform_admin_full()
              or (organization_id in (select public.fn_user_org_ids())
                  and public.fn_role_at_least(organization_id, 'manager')));

drop policy if exists crm_agent_stage_rules_manager_update on public.crm_agent_stage_rules;
create policy crm_agent_stage_rules_manager_update on public.crm_agent_stage_rules
  for update
  using (public.fn_is_platform_admin_full()
         or (organization_id in (select public.fn_user_org_ids())
             and public.fn_role_at_least(organization_id, 'manager')))
  with check (public.fn_is_platform_admin_full()
              or (organization_id in (select public.fn_user_org_ids())
                  and public.fn_role_at_least(organization_id, 'manager')));

drop policy if exists crm_agent_stage_rules_manager_delete on public.crm_agent_stage_rules;
create policy crm_agent_stage_rules_manager_delete on public.crm_agent_stage_rules
  for delete
  using (public.fn_is_platform_admin_full()
         or (organization_id in (select public.fn_user_org_ids())
             and public.fn_role_at_least(organization_id, 'manager')));

-- (c) A trilha de execuções é só do servidor (idempotência do agente): ninguém a lê pela sessão — ela
--     aponta para leads que o recorte de permissões pode esconder de quem pergunta — e a aplicação não a lê.
drop policy if exists tenant_isolation_crm_agent_rule_executions_all on public.crm_agent_rule_executions;
revoke all on public.crm_agent_rule_executions from anon, authenticated;
