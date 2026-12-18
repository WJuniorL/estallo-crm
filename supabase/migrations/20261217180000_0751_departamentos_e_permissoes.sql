-- manifest: **Departamentos e permissões individuais.** Visibilidade por módulo, canais e funis, excluir e exportar, por departamento e por pessoa, aplicados por RLS (policies restritivas). Sem departamento nem ajuste, o acesso continua o de antes; `admin` nunca é recortado.
--
-- Spec: docs/specs/23-spec-departamentos-e-permissoes.md.
--
-- COMO SE COMBINA: ajuste individual -> departamento -> padrão de hoje, campo a campo. O papel é o teto: tudo aqui é
-- policy RESTRICTIVE (só tira), com UMA exceção declarada em `conversations` e `crm_leads`, onde o nível escolhido
-- pelo administrador vence `settings.visibility_mode` (a regra geral dos Atendentes). `admin` ignora os dois.
--
-- LISTAS: `canais`/`funis` ausente = herda; `[]` = todos; preenchida = só aqueles. Os ids ficam em jsonb SEM chave
-- estrangeira DE PROPÓSITO: com cascade, apagar o único canal da lista a deixaria vazia, e vazia quer dizer "todos".
--
-- DESEMPENHO (lição da 0711): nada é chamado por linha para quem não tem recorte — `organization_id in (select
-- fn_orgs_sem_recorte())` é avaliado uma vez. Para quem tem, `fn_meus_recortes()` é lida uma vez por subplano.

create table if not exists public.departments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  permissions jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  constraint departments_name_check check (char_length(btrim(name)) between 1 and 80)
);
create unique index if not exists departments_nome_unico on public.departments (organization_id, lower(btrim(name)));

alter table public.user_organizations add column if not exists department_id uuid;
alter table public.user_organizations add column if not exists permission_overrides jsonb;
create index if not exists idx_user_organizations_department
  on public.user_organizations (organization_id, department_id) where department_id is not null;

-- O formato do jsonb, num lugar só (espelho de lib/permissoes/schema.ts).
create or replace function public.fn_permissoes_validas(p jsonb)
returns boolean language sql immutable set search_path = public as $$
  select p is null or (
    jsonb_typeof(p) = 'object'
    and not exists (select 1 from jsonb_object_keys(case when jsonb_typeof(p) = 'object' then p else '{}' end) k
                     where k not in ('recursos', 'canais', 'funis'))
    and (not p ? 'recursos' or (
      jsonb_typeof(p->'recursos') = 'object'
      and not exists (
        select 1 from jsonb_each(case when jsonb_typeof(p->'recursos') = 'object' then p->'recursos' else '{}' end) r
         where r.key not in ('conversas','negocios','contatos','agentes','automacoes','relatorios','configuracoes')
            or jsonb_typeof(r.value) <> 'object'
            or exists (
              select 1 from jsonb_each(case when jsonb_typeof(r.value) = 'object' then r.value else '{}' end) c
               where case c.key
                 when 'visibilidade' then jsonb_typeof(c.value) <> 'string' or not (
                   (c.value #>> '{}') in ('nenhum','todos')
                   or ((c.value #>> '{}') in ('meus','departamento')
                       and r.key in ('conversas','negocios','contatos','relatorios')))
                 when 'excluir' then jsonb_typeof(c.value) <> 'boolean'
                 when 'exportar' then jsonb_typeof(c.value) <> 'boolean'
                 else true end))))
    and not exists (
      select 1 from (values ('canais'), ('funis')) l(chave)
       where p ? l.chave and (
         jsonb_typeof(p->l.chave) <> 'array'
         or exists (
           select 1 from jsonb_array_elements(case when jsonb_typeof(p->l.chave) = 'array' then p->l.chave else '[]' end) i
            where jsonb_typeof(i) <> 'string'
               or (i #>> '{}') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')))
  );
$$;
revoke execute on function public.fn_permissoes_validas(jsonb) from public, anon;
grant execute on function public.fn_permissoes_validas(jsonb) to authenticated, service_role;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'departments_permissions_check') then
    alter table public.departments add constraint departments_permissions_check
      check (public.fn_permissoes_validas(permissions));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'user_organizations_permission_overrides_check') then
    alter table public.user_organizations add constraint user_organizations_permission_overrides_check
      check (public.fn_permissoes_validas(permission_overrides));
  end if;
  -- NO ACTION: departamento com gente não some. Excluir devolveria todos ao padrão, que pode ser MAIS acesso.
  -- (A exclusão da organização apaga os dois lados na mesma instrução, e NO ACTION confere no fim dela.)
  if not exists (select 1 from pg_constraint where conname = 'user_organizations_department_fk') then
    alter table public.user_organizations add constraint user_organizations_department_fk
      foreign key (organization_id, department_id) references public.departments (organization_id, id);
  end if;
end $$;

alter table public.departments enable row level security;
revoke all on public.departments from public, anon;
grant select, insert, update, delete on public.departments to authenticated;
grant all on public.departments to service_role;
drop policy if exists tenant_isolation_departments_select on public.departments;
create policy tenant_isolation_departments_select on public.departments
  for select to authenticated
  using (organization_id in (select public.fn_user_org_ids()) or (select public.fn_is_platform_admin()));
drop policy if exists tenant_isolation_departments_all on public.departments;
create policy tenant_isolation_departments_all on public.departments
  for all to authenticated
  using (organization_id in (select public.fn_user_org_ids()) and public.fn_role_at_least(organization_id, 'admin'))
  with check (organization_id in (select public.fn_user_org_ids()) and public.fn_role_at_least(organization_id, 'admin'));

-- ── O cálculo ────────────────────────────────────────────────────────────────

-- Espelho EXATO de calcularPermissao (lib/permissoes/efetiva.ts). Quem reprova divergência:
-- tests/invariants/permissoes-departamentos.test.ts (paridade).
create or replace function public.fn_permissao_calcular(p_papel text, p_departamento jsonb, p_ajuste jsonb, p_modo text)
returns jsonb language sql immutable set search_path = public as $$
  select case when p_papel is null then null else jsonb_build_object(
    'recorte', p_papel <> 'admin' and (p_departamento is not null or p_ajuste is not null),
    'recursos', (
      select jsonb_object_agg(r.recurso, jsonb_build_object(
        'visibilidade', case when p_papel = 'admin' then 'todos' else coalesce(
          p_ajuste #>> array['recursos', r.recurso, 'visibilidade'],
          p_departamento #>> array['recursos', r.recurso, 'visibilidade'],
          case when p_papel = 'agent' and r.recurso in ('conversas', 'negocios') then
            case coalesce(p_modo, 'own_and_unassigned')
              when 'all' then 'todos' when 'own_and_unassigned' then 'meus' else 'somente_meus' end
          else 'todos' end) end,
        'excluir', r.pode_excluir and (p_papel = 'admin' or coalesce(
          (p_ajuste #>> array['recursos', r.recurso, 'excluir'])::boolean,
          (p_departamento #>> array['recursos', r.recurso, 'excluir'])::boolean, true)),
        'exportar', r.pode_exportar and (p_papel = 'admin' or coalesce(
          (p_ajuste #>> array['recursos', r.recurso, 'exportar'])::boolean,
          (p_departamento #>> array['recursos', r.recurso, 'exportar'])::boolean, true))))
      from (
        select v.recurso,
               n.nivel >= v.piso_excluir as pode_excluir,
               n.nivel >= v.piso_exportar as pode_exportar
          from (values
            -- O TETO: o menor papel que faz isso hoje (viewer 1, agent 2, manager 3, admin 4). 9 = a ação não existe.
            ('conversas', 3, 2), ('negocios', 2, 9), ('contatos', 2, 2), ('agentes', 9, 9),
            ('automacoes', 3, 3), ('relatorios', 9, 9), ('configuracoes', 9, 9)
          ) v(recurso, piso_excluir, piso_exportar),
          (select case p_papel when 'viewer' then 1 when 'agent' then 2 when 'manager' then 3 when 'admin' then 4 else 0 end) n(nivel)
      ) r),
    'canais', case when p_papel = 'admin' then '[]'::jsonb else coalesce(p_ajuste->'canais', p_departamento->'canais', '[]'::jsonb) end,
    'funis', case when p_papel = 'admin' then '[]'::jsonb else coalesce(p_ajuste->'funis', p_departamento->'funis', '[]'::jsonb) end
  ) end;
$$;
revoke execute on function public.fn_permissao_calcular(text, jsonb, jsonb, text) from public, anon, authenticated;
grant execute on function public.fn_permissao_calcular(text, jsonb, jsonb, text) to service_role;

-- De QUALQUER membro: só o servidor (roteador, avisos, transferência) pergunta por outra pessoa.
create or replace function public.fn_permissao_efetiva(p_org uuid, p_user uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select public.fn_permissao_calcular(m.role, d.permissions, m.permission_overrides, o.settings->>'visibility_mode')
    from public.user_organizations m
    join public.organizations o on o.id = m.organization_id
    left join public.departments d on d.organization_id = m.organization_id and d.id = m.department_id
   where m.organization_id = p_org and m.user_id = p_user and m.revoked_at is null
   limit 1;
$$;
revoke execute on function public.fn_permissao_efetiva(uuid, uuid) from public, anon, authenticated;
grant execute on function public.fn_permissao_efetiva(uuid, uuid) to service_role;

-- A minha, para a sessão. Suporte ativo na organização usa o papel do suporte, sem recorte.
create or replace function public.fn_minha_permissao(p_org uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select case
    when p_org not in (select public.fn_user_org_ids()) then null
    when (select (s->>'organization_id')::uuid = p_org and s->>'status' = 'active'
            from (select public.fn_support_context() s) c)
      then public.fn_permissao_calcular(public.fn_user_role_in_org(p_org), null, null, 'all')
    else public.fn_permissao_efetiva(p_org, auth.uid())
  end;
$$;
revoke execute on function public.fn_minha_permissao(uuid) from public, anon;
grant execute on function public.fn_minha_permissao(uuid) to authenticated, service_role;

-- As organizações em que a sessão NÃO tem recorte. A ordem dos testes importa: o barato primeiro.
-- `rows 1`: com a estimativa padrão (1000) o custo da policy passa do jit_above_cost e TODA listagem compila JIT
-- (medido: inbox de 56 ms para 2,6 s). A sessão tem uma organização ativa; 1 é a verdade.
create or replace function public.fn_orgs_sem_recorte()
returns setof uuid language sql stable security definer set search_path = public rows 1 as $$
  select o.id
    from (select public.fn_user_org_ids() as id) o
    left join public.user_organizations m
      on m.organization_id = o.id and m.user_id = auth.uid() and m.revoked_at is null
   where m.id is null
      or (m.department_id is null and m.permission_overrides is null)
      or public.fn_user_role_in_org(o.id) = 'admin'
      or (select (s->>'organization_id')::uuid = o.id and s->>'status' = 'active'
            from (select public.fn_support_context() s) c);
$$;
revoke execute on function public.fn_orgs_sem_recorte() from public, anon;
grant execute on function public.fn_orgs_sem_recorte() to authenticated, service_role;

create or replace function public.fn_menor_nivel(a text, b text)
returns text language sql immutable set search_path = public as $$
  select case when array_position(array['nenhum','somente_meus','meus','departamento','todos'], a)
                <= array_position(array['nenhum','somente_meus','meus','departamento','todos'], b) then a else b end;
$$;
revoke execute on function public.fn_menor_nivel(text, text) from public, anon;
grant execute on function public.fn_menor_nivel(text, text) to authenticated, service_role;

-- Sem SECURITY DEFINER nem `set`, para o planejador a embutir na policy.
create or replace function public.fn_alcanca_dono(p_nivel text, p_dono uuid, p_eu uuid, p_colegas uuid[])
returns boolean language sql immutable set search_path = '' as $$
  select case p_nivel
    when 'todos' then true
    when 'departamento' then p_dono is null or p_dono = p_eu or p_dono = any (p_colegas)
    when 'meus' then p_dono is null or p_dono = p_eu
    when 'somente_meus' then coalesce(p_dono = p_eu, false)
    else false end;
$$;
revoke execute on function public.fn_alcanca_dono(text, uuid, uuid, uuid[]) from public, anon;
grant execute on function public.fn_alcanca_dono(text, uuid, uuid, uuid[]) to authenticated, service_role;

-- Uma linha por organização em que a sessão TEM recorte.
-- `x-estallo-recorte: relatorios` é posto pelo servidor nas consultas de relatório: aperta conversas e negócios até o
-- nível de Relatórios. Não é barreira de segurança (só aperta o que a pessoa já veria), é o que faz o número bater.
create or replace function public.fn_meus_recortes()
returns table (
  organization_id uuid, eu uuid, conversas text, negocios text, contatos text, agentes text, automacoes text,
  canais uuid[], funis uuid[], colegas uuid[],
  exclui_conversas boolean, exclui_negocios boolean, exclui_contatos boolean, exclui_agentes boolean, exclui_automacoes boolean
) language sql stable security definer set search_path = public rows 1 as $$
  with p as (
    select m.organization_id as org, m.department_id as dep, public.fn_permissao_efetiva(m.organization_id, m.user_id) as v,
           (nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-estallo-recorte') is not distinct from 'relatorios' as rel
      from public.user_organizations m
     where m.user_id = auth.uid() and m.revoked_at is null
       and m.organization_id not in (select public.fn_orgs_sem_recorte())
  )
  select p.org, auth.uid(),
    case when rel then public.fn_menor_nivel(v #>> '{recursos,conversas,visibilidade}', v #>> '{recursos,relatorios,visibilidade}')
         else v #>> '{recursos,conversas,visibilidade}' end,
    case when rel then public.fn_menor_nivel(v #>> '{recursos,negocios,visibilidade}', v #>> '{recursos,relatorios,visibilidade}')
         else v #>> '{recursos,negocios,visibilidade}' end,
    v #>> '{recursos,contatos,visibilidade}', v #>> '{recursos,agentes,visibilidade}', v #>> '{recursos,automacoes,visibilidade}',
    array(select jsonb_array_elements_text(v->'canais')::uuid),
    array(select jsonb_array_elements_text(v->'funis')::uuid),
    array(select c.user_id from public.user_organizations c
           where c.organization_id = p.org and c.department_id = p.dep and c.revoked_at is null),
    (v #>> '{recursos,conversas,excluir}')::boolean, (v #>> '{recursos,negocios,excluir}')::boolean,
    (v #>> '{recursos,contatos,excluir}')::boolean, (v #>> '{recursos,agentes,excluir}')::boolean,
    (v #>> '{recursos,automacoes,excluir}')::boolean
  from p;
$$;
revoke execute on function public.fn_meus_recortes() from public, anon;
grant execute on function public.fn_meus_recortes() to authenticated, service_role;

-- Quem sai da organização sai do departamento e perde os ajustes: senão o departamento nunca poderia ser excluído
-- (a FK conta a linha revogada, e a tela não a mostra para mover) e a volta da pessoa traria um acesso esquecido.
create or replace function public.fn_membro_revogado_sai_do_departamento()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.revoked_at is not null and old.revoked_at is null then
    new.department_id := null;
    new.permission_overrides := null;
  end if;
  return new;
end $$;
revoke execute on function public.fn_membro_revogado_sai_do_departamento() from public, anon;
drop trigger if exists trg_membro_revogado_sai_do_departamento on public.user_organizations;
create trigger trg_membro_revogado_sai_do_departamento before update of revoked_at on public.user_organizations
  for each row execute function public.fn_membro_revogado_sai_do_departamento();
update public.user_organizations set department_id = null, permission_overrides = null
 where revoked_at is not null and (department_id is not null or permission_overrides is not null);

-- ── Perguntas sobre OUTRA pessoa (servidor) ──────────────────────────────────

-- Atende por este número? Sem recorte: qualquer membro ativo, como antes.
create or replace function public.fn_usuario_atende_canal(p_org uuid, p_user uuid, p_canal uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select not (v->>'recorte')::boolean
        or (v #>> '{recursos,conversas,visibilidade}' <> 'nenhum'
            and (v->'canais' = '[]'::jsonb or v->'canais' ? p_canal::text))
      from (select public.fn_permissao_efetiva(p_org, p_user) as v) x where v is not null), false);
$$;
revoke execute on function public.fn_usuario_atende_canal(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.fn_usuario_atende_canal(uuid, uuid, uuid) to service_role;

create or replace function public.fn_usuario_usa_funil(p_org uuid, p_user uuid, p_funil uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select not (v->>'recorte')::boolean
        or (v #>> '{recursos,negocios,visibilidade}' <> 'nenhum'
            and (v->'funis' = '[]'::jsonb or v->'funis' ? p_funil::text))
      from (select public.fn_permissao_efetiva(p_org, p_user) as v) x where v is not null), false);
$$;
revoke execute on function public.fn_usuario_usa_funil(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.fn_usuario_usa_funil(uuid, uuid, uuid) to service_role;

create or replace function public.fn_usuarios_que_atendem(p_org uuid, p_canal uuid)
returns setof uuid language sql stable security definer set search_path = public as $$
  select m.user_id from public.user_organizations m
   where m.organization_id = p_org and m.revoked_at is null
     and public.fn_usuario_atende_canal(p_org, m.user_id, p_canal);
$$;
revoke execute on function public.fn_usuarios_que_atendem(uuid, uuid) from public, anon, authenticated;
grant execute on function public.fn_usuarios_que_atendem(uuid, uuid) to service_role;

-- A conversa está ao alcance desta pessoa? SÓ o recorte: sem departamento nem ajuste devolve true, e a regra de antes
-- (papel, visibility_mode) segue com quem já a aplicava. Quem não é membro ativo: false.
create or replace function public.fn_recorte_alcanca_conversa(p_user uuid, p_conversa uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select not (v->>'recorte')::boolean
        or ((v->'canais' = '[]'::jsonb or v->'canais' ? c.channel_session_id::text)
            and public.fn_alcanca_dono(v #>> '{recursos,conversas,visibilidade}', c.assigned_to_user_id, p_user,
              array(select k.user_id from public.user_organizations m
                      join public.user_organizations k on k.organization_id = m.organization_id and k.department_id = m.department_id
                                                     and k.revoked_at is null
                     where m.organization_id = c.organization_id and m.user_id = p_user)))
      from public.conversations c, lateral (select public.fn_permissao_efetiva(c.organization_id, p_user) as v) x
     where c.id = p_conversa and v is not null), false);
$$;
revoke execute on function public.fn_recorte_alcanca_conversa(uuid, uuid) from public, anon, authenticated;
grant execute on function public.fn_recorte_alcanca_conversa(uuid, uuid) to service_role;

create or replace function public.fn_usuarios_que_alcancam_conversa(p_org uuid, p_conversa uuid)
returns setof uuid language sql stable security definer set search_path = public as $$
  select m.user_id from public.user_organizations m
   where m.organization_id = p_org and m.revoked_at is null
     and public.fn_recorte_alcanca_conversa(m.user_id, p_conversa);
$$;
revoke execute on function public.fn_usuarios_que_alcancam_conversa(uuid, uuid) from public, anon, authenticated;
grant execute on function public.fn_usuarios_que_alcancam_conversa(uuid, uuid) to service_role;

-- Contatos como CONJUNTOS calculados uma vez por consulta (hashed SubPlan), nunca uma função por linha: medido,
-- a versão por linha levava 50 s para listar 20 mil contatos. SECURITY DEFINER porque a segunda pergunta é sobre as
-- conversas que a pessoa NÃO vê; ambas só olham organizações em que a sessão tem recorte.
-- Contatos alcançados por uma conversa ou um negócio que a pessoa vê.
create or replace function public.fn_contatos_por_item_do_recorte()
returns setof uuid language sql stable security definer set search_path = public rows 100 as $$
  select c.contact_id from public.conversations c join public.fn_meus_recortes() r on r.organization_id = c.organization_id
   where (r.canais = '{}' or c.channel_session_id = any (r.canais))
     and public.fn_alcanca_dono(r.conversas, c.assigned_to_user_id, r.eu, r.colegas)
  union
  select l.contact_id from public.crm_leads l join public.fn_meus_recortes() r on r.organization_id = l.organization_id
   where l.contact_id is not null and (r.funis = '{}' or l.pipeline_id = any (r.funis))
     and public.fn_alcanca_dono(r.negocios, l.owner_user_id, r.eu, r.colegas);
$$;
revoke execute on function public.fn_contatos_por_item_do_recorte() from public, anon;
grant execute on function public.fn_contatos_por_item_do_recorte() to authenticated, service_role;
-- Contatos com conversa, e nenhuma nos canais da pessoa.
create or replace function public.fn_contatos_fora_dos_meus_canais()
returns setof uuid language sql stable security definer set search_path = public rows 100 as $$
  select c.contact_id from public.conversations c join public.fn_meus_recortes() r on r.organization_id = c.organization_id
   where r.canais <> '{}'
   group by c.contact_id, r.canais having not bool_or(c.channel_session_id = any (r.canais));
$$;
revoke execute on function public.fn_contatos_fora_dos_meus_canais() from public, anon;
grant execute on function public.fn_contatos_fora_dos_meus_canais() to authenticated, service_role;

-- As duas perguntas que as funções SECURITY DEFINER chamadas pela sessão precisam fazer (nelas a RLS não vale).
-- Sem sessão (worker com a chave de serviço) não há recorte a aplicar.
create or replace function public.fn_sessao_alcanca_conversa(p_conversa uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is null or public.fn_is_platform_admin()
      or exists (select 1 from public.conversations c
                  where c.id = p_conversa and c.organization_id in (select public.fn_orgs_sem_recorte()))
      or public.fn_recorte_alcanca_conversa(auth.uid(), p_conversa);
$$;
revoke execute on function public.fn_sessao_alcanca_conversa(uuid) from public, anon, authenticated;
grant execute on function public.fn_sessao_alcanca_conversa(uuid) to service_role;

create or replace function public.fn_sessao_alcanca_contato(p_contato uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is null or public.fn_is_platform_admin()
      or exists (select 1 from public.contacts k
                  where k.id = p_contato and k.organization_id in (select public.fn_orgs_sem_recorte()))
      or p_contato in (select public.fn_contatos_por_item_do_recorte())
      or (exists (select 1 from public.contacts k join public.fn_meus_recortes() r on r.organization_id = k.organization_id
                   where k.id = p_contato and public.fn_alcanca_dono(r.contatos, k.carteira_user_id, r.eu, r.colegas))
          and p_contato not in (select public.fn_contatos_fora_dos_meus_canais()));
$$;
revoke execute on function public.fn_sessao_alcanca_contato(uuid) from public, anon, authenticated;
grant execute on function public.fn_sessao_alcanca_contato(uuid) to service_role;

-- Itens abertos que ficaram com alguém que não os enxerga mais.
create or replace function public.fn_itens_fora_do_alcance(p_org uuid, p_user uuid)
returns table (conversas integer, negocios integer) language sql stable security definer set search_path = public as $$
  select
    (select count(*)::integer from public.conversations c
      where c.organization_id = p_org and c.assigned_to_user_id = p_user
        and c.status in ('open','pending','claimed','ai_handling')
        and not public.fn_recorte_alcanca_conversa(p_user, c.id)),
    (select count(*)::integer from public.crm_leads l
      where l.organization_id = p_org and l.owner_user_id = p_user and l.status = 'open'
        and not public.fn_usuario_usa_funil(p_org, p_user, l.pipeline_id));
$$;
revoke execute on function public.fn_itens_fora_do_alcance(uuid, uuid) from public, anon, authenticated;
grant execute on function public.fn_itens_fora_do_alcance(uuid, uuid) to service_role;

-- As duas funções antigas passam a obedecer o recorte (nível de dono; o canal e o funil ficam com a RLS da linha).
create or replace function public.fn_can_view_conversation(p_org uuid, p_assigned_to_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when public.fn_is_platform_admin() then true
    when public.fn_user_role_in_org(p_org) is null then false
    when p_org not in (select public.fn_orgs_sem_recorte()) then exists (
      select 1 from public.fn_meus_recortes() r where r.organization_id = p_org
         and public.fn_alcanca_dono(r.conversas, p_assigned_to_user_id, r.eu, r.colegas))
    when public.fn_user_role_in_org(p_org) in ('viewer','manager','admin') then true
    when p_assigned_to_user_id = auth.uid() then true
    else case coalesce((select settings->>'visibility_mode' from public.organizations where id = p_org), 'own_and_unassigned')
         when 'all' then true
         when 'own_and_unassigned' then p_assigned_to_user_id is null
         else false end
  end;
$$;
revoke all on function public.fn_can_view_conversation(uuid, uuid) from public, anon;
grant execute on function public.fn_can_view_conversation(uuid, uuid) to authenticated, service_role;

create or replace function public.fn_can_view_lead(p_org uuid, p_owner_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when public.fn_is_platform_admin() then true
    when public.fn_user_role_in_org(p_org) is null then false
    when p_org not in (select public.fn_orgs_sem_recorte()) then exists (
      select 1 from public.fn_meus_recortes() r where r.organization_id = p_org
         and public.fn_alcanca_dono(r.negocios, p_owner_user_id, r.eu, r.colegas))
    when public.fn_user_role_in_org(p_org) in ('viewer','manager','admin') then true
    when p_owner_user_id = auth.uid() then true
    else case coalesce((select settings->>'visibility_mode' from public.organizations where id = p_org), 'own_and_unassigned')
         when 'all' then true
         when 'own_and_unassigned' then p_owner_user_id is null
         else false end
  end;
$$;
revoke all on function public.fn_can_view_lead(uuid, uuid) from public, anon;
grant execute on function public.fn_can_view_lead(uuid, uuid) to authenticated, service_role;

-- ── As policies das tabelas-raiz ─────────────────────────────────────────────

drop policy if exists recorte_permissoes on public.conversations;
create policy recorte_permissoes on public.conversations as restrictive for all to authenticated
  using (
    organization_id in (select public.fn_orgs_sem_recorte())
    or (select public.fn_is_platform_admin())
    or otis_user_id = (select auth.uid())
    or exists (select 1 from public.fn_meus_recortes() r
                where r.organization_id = conversations.organization_id
                  and (r.canais = '{}' or conversations.channel_session_id = any (r.canais))
                  and public.fn_alcanca_dono(r.conversas, conversations.assigned_to_user_id, r.eu, r.colegas))
  );
drop policy if exists recorte_permissoes_delete on public.conversations;
create policy recorte_permissoes_delete on public.conversations as restrictive for delete to authenticated
  using (
    organization_id in (select public.fn_orgs_sem_recorte())
    or (select public.fn_is_platform_admin())
    or exists (select 1 from public.fn_meus_recortes() r
                where r.organization_id = conversations.organization_id and r.exclui_conversas)
  );
-- Junto com a irmã de crm_leads, a ÚNICA coisa que amplia: o nível escolhido pelo administrador vence visibility_mode.
drop policy if exists conversations_select_recorte on public.conversations;
create policy conversations_select_recorte on public.conversations for select to authenticated
  using (exists (select 1 from public.fn_meus_recortes() r
                  where r.organization_id = conversations.organization_id
                    and public.fn_alcanca_dono(r.conversas, conversations.assigned_to_user_id, r.eu, r.colegas)));

drop policy if exists recorte_permissoes on public.crm_leads;
create policy recorte_permissoes on public.crm_leads as restrictive for all to authenticated
  using (
    organization_id in (select public.fn_orgs_sem_recorte())
    or (select public.fn_is_platform_admin())
    or exists (select 1 from public.fn_meus_recortes() r
                where r.organization_id = crm_leads.organization_id
                  and (r.funis = '{}' or crm_leads.pipeline_id = any (r.funis))
                  and public.fn_alcanca_dono(r.negocios, crm_leads.owner_user_id, r.eu, r.colegas))
  );
drop policy if exists recorte_permissoes_delete on public.crm_leads;
create policy recorte_permissoes_delete on public.crm_leads as restrictive for delete to authenticated
  using (
    organization_id in (select public.fn_orgs_sem_recorte())
    or (select public.fn_is_platform_admin())
    or exists (select 1 from public.fn_meus_recortes() r
                where r.organization_id = crm_leads.organization_id and r.exclui_negocios)
  );
drop policy if exists crm_leads_select_recorte on public.crm_leads;
create policy crm_leads_select_recorte on public.crm_leads for select to authenticated
  using (exists (select 1 from public.fn_meus_recortes() r
                  where r.organization_id = crm_leads.organization_id
                    and public.fn_alcanca_dono(r.negocios, crm_leads.owner_user_id, r.eu, r.colegas)));

-- Contato: pelo próprio nível, ou porque a pessoa enxerga uma conversa ou um negócio dele (senão a conversa permitida
-- apareceria sem nome).
drop policy if exists recorte_permissoes on public.contacts;
create policy recorte_permissoes on public.contacts as restrictive for all to authenticated
  using (
    organization_id in (select public.fn_orgs_sem_recorte())
    or (select public.fn_is_platform_admin())
    or id in (select public.fn_contatos_por_item_do_recorte())
    or (exists (select 1 from public.fn_meus_recortes() r
                 where r.organization_id = contacts.organization_id
                   and public.fn_alcanca_dono(r.contatos, contacts.carteira_user_id, r.eu, r.colegas))
        and id not in (select public.fn_contatos_fora_dos_meus_canais()))
  );
-- A versão por linha que a policy acima substituiu (só existiu em bancos de desenvolvimento).
drop function if exists public.fn_contato_fora_dos_canais(uuid, uuid[]);
drop policy if exists recorte_permissoes_delete on public.contacts;
create policy recorte_permissoes_delete on public.contacts as restrictive for delete to authenticated
  using (
    organization_id in (select public.fn_orgs_sem_recorte())
    or (select public.fn_is_platform_admin())
    or exists (select 1 from public.fn_meus_recortes() r
                where r.organization_id = contacts.organization_id and r.exclui_contatos)
  );

drop policy if exists recorte_permissoes on public.channel_sessions;
create policy recorte_permissoes on public.channel_sessions as restrictive for all to authenticated
  using (
    organization_id in (select public.fn_orgs_sem_recorte())
    or (select public.fn_is_platform_admin())
    or exists (select 1 from public.fn_meus_recortes() r
                where r.organization_id = channel_sessions.organization_id
                  and (r.canais = '{}' or channel_sessions.id = any (r.canais)))
  );
drop policy if exists recorte_permissoes on public.crm_pipelines;
create policy recorte_permissoes on public.crm_pipelines as restrictive for all to authenticated
  using (
    organization_id in (select public.fn_orgs_sem_recorte())
    or (select public.fn_is_platform_admin())
    or exists (select 1 from public.fn_meus_recortes() r
                where r.organization_id = crm_pipelines.organization_id
                  and (r.funis = '{}' or crm_pipelines.id = any (r.funis)))
  );

-- Mensagem: a leitura já segue a conversa (messages_select); falta a escrita direta.
drop policy if exists recorte_permissoes_insert on public.messages;
create policy recorte_permissoes_insert on public.messages as restrictive for insert to authenticated
  with check (organization_id in (select public.fn_orgs_sem_recorte())
    or exists (select 1 from public.conversations c where c.id = messages.conversation_id));
drop policy if exists recorte_permissoes_update on public.messages;
create policy recorte_permissoes_update on public.messages as restrictive for update to authenticated
  using (organization_id in (select public.fn_orgs_sem_recorte())
    or exists (select 1 from public.conversations c where c.id = messages.conversation_id));

-- Tarefa atribuída a mim (ou criada por mim) aparece mesmo que o negócio dela esteja fora do meu alcance.
drop policy if exists recorte_permissoes on public.crm_tasks;
create policy recorte_permissoes on public.crm_tasks as restrictive for all to authenticated
  using (
    organization_id in (select public.fn_orgs_sem_recorte())
    or (select public.fn_is_platform_admin())
    or assigned_to = (select auth.uid())
    or created_by = (select auth.uid())
    or ((lead_id is null or exists (select 1 from public.crm_leads l where l.id = crm_tasks.lead_id))
        and (contact_id is null or lead_id is not null or exists (select 1 from public.contacts k where k.id = crm_tasks.contact_id)))
  );

-- O aviso da Central repete nome e trecho do assunto: segue o assunto.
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
         when 'followup_enrollment' then exists (select 1 from public.followup_enrollments e where e.id = ref_id)
         else true end
  );

-- O PDF da proposta é lido pela organização inteira no Storage: segue a proposta.
-- Em plpgsql (e security invoker, a RLS de crm_proposals vale como a da sessão) para o planejador não expandir as
-- policies da proposta dentro de TODA leitura de storage.objects: o `exists` direto custava 33 s de JIT por consulta.
create or replace function public.fn_pdf_de_proposta_visivel(p_name text)
returns boolean language plpgsql stable set search_path = public as $$
begin
  return exists (select 1 from public.crm_proposals p where p.pdf_path = p_name);
end $$;
revoke execute on function public.fn_pdf_de_proposta_visivel(text) from public, anon;
grant execute on function public.fn_pdf_de_proposta_visivel(text) to authenticated, service_role;

do $$
begin
  if to_regclass('storage.objects') is not null then
    drop policy if exists "propostas: recorte de permissoes" on storage.objects;
    create policy "propostas: recorte de permissoes" on storage.objects as restrictive for select to authenticated
      using (bucket_id <> 'propostas'
        or split_part(name, '/', 1) in (select o::text from public.fn_orgs_sem_recorte() o)
        or (select public.fn_is_platform_admin())
        or public.fn_pdf_de_proposta_visivel(objects.name));
  end if;
end $$;

-- O exporte LGPD é a ficha inteira do titular: só quem administra lê (a rota já serve por URL assinada a admin).
do $$
begin
  if to_regclass('storage.objects') is not null then
    drop policy if exists "lgpd-exports: so administrador" on storage.objects;
    create policy "lgpd-exports: so administrador" on storage.objects as restrictive for select to authenticated
      using (case when bucket_id = 'lgpd-exports'
                  then (select public.fn_is_platform_admin())
                    or exists (select 1 from public.user_organizations uo
                                where uo.user_id = auth.uid() and uo.revoked_at is null and uo.role = 'admin'
                                  and uo.organization_id::text = split_part(objects.name, '/', 1))
                  else true end);
  end if;
end $$;

-- `event_log` carrega trecho de mensagem no payload e não aponta para a conversa por coluna: fecha inteiro para quem
-- tem recorte. Os leitores do produto usam a chave de serviço com a organização da sessão.
drop policy if exists recorte_permissoes on public.event_log;
create policy recorte_permissoes on public.event_log as restrictive for select to authenticated
  using (organization_id in (select public.fn_orgs_sem_recorte()) or (select public.fn_is_platform_admin()));

-- ── As derivadas, pelo catálogo ──────────────────────────────────────────────

-- Toda tabela legível pela sessão que aponta para conversa, negócio, contato, funil ou canal segue o que aponta.
-- Migration que criar tabela assim chama esta função no fim (como fn_aplicar_travas_de_suporte); quem esquece é
-- reprovado por tests/invariants/permissoes-varredura.test.ts, que tem a lista de exceções com o motivo.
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
      ('followup_enrollment_events', 'enrollment_id', 'followup_enrollments'),
      ('followup_execution_steps', 'enrollment_id', 'followup_enrollments'),
      ('followup_execution_effects', 'enrollment_id', 'followup_enrollments'),
      ('followup_execution_attempts', 'job_id', 'job_queue'),
      ('followup_execution_attempt_jobs', 'job_id', 'job_queue'),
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
      ('automation_rules','automacoes'), ('automation_run_steps','automacoes'), ('followup_flow_versions','automacoes')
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

-- ── Funções SECURITY DEFINER que a sessão chama: a RLS não vale dentro delas ─

create or replace function public.fn_conversation_assign(p_organization_id uuid, p_conversation_id uuid, p_to_user_id uuid, p_reason text, p_expected_assignee uuid DEFAULT NULL::uuid, p_enforce_expected boolean DEFAULT false)
 RETURNS SETOF conversations
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
declare
  v_from uuid;
  v_conv public.conversations%rowtype;
begin
  if not public.fn_support_write_allowed(p_organization_id) then raise exception 'support_readonly' using errcode='42501'; end if;
  if auth.uid() is not null
     and not public.fn_role_at_least(p_organization_id, 'agent') then
    raise exception 'caller_not_authorized_for_org'
      using hint = 'caller must be an active agent+ member of the organization';
  end if;

  if p_to_user_id is not null then
    if coalesce(public.fn_member_role_in_org(p_to_user_id, p_organization_id), 'none')
         not in ('agent','manager','admin') then
      raise exception 'assignee_not_eligible_member'
        using hint = 'target must be an active agent+ member of the organization';
    end if;
  end if;

  select assigned_to_user_id into v_from
    from public.conversations
   where id = p_conversation_id
     and organization_id = p_organization_id
   for no key update;

  if not found then
    return;
  end if;

  -- Recorte de permissões: quem não alcança a conversa não a move, e ninguém recebe conversa de um número que não vê.
  if not public.fn_sessao_alcanca_conversa(p_conversation_id) then
    return;
  end if;
  if p_to_user_id is not null and not exists (
    select 1 from public.conversations c where c.id = p_conversation_id
       and public.fn_usuario_atende_canal(p_organization_id, p_to_user_id, c.channel_session_id)) then
    raise exception 'assignee_not_eligible_member'
      using hint = 'target has no access to this channel';
  end if;

  if p_enforce_expected and v_from is distinct from p_expected_assignee then
    return;
  end if;

  update public.conversations
     set assigned_to_user_id = p_to_user_id,
         -- Desnormalizado JUNTO com o dono, na mesma transação: nunca existe
         -- uma janela em que id e nome discordam. NULL junto com o id quando
         -- a atribuição é removida (release) — nunca sobra um nome órfão de
         -- dono nenhum. Lido de auth.users porque quem chama esta função
         -- (RPC) não necessariamente tem acesso ao Admin API — a definer
         -- resolve por dentro.
         assigned_to_user_name = case
           when p_to_user_id is null then null
           else (select raw_user_meta_data ->> 'full_name' from auth.users where id = p_to_user_id)
         end,
         assigned_at = case when p_to_user_id is null then null else now() end,
         assignee_kind = case when p_to_user_id is null then null else 'user' end,
         status = case when p_to_user_id is null then 'open' else 'claimed' end,
         status_changed_at = now(),
         unread_count_for_assignee = 0,
         bot_silenced_until = case
           when p_reason = 'routing'  then bot_silenced_until
           when p_to_user_id is null  then (case when last_handoff_at is null
                                                 then null
                                                 else bot_silenced_until end)
           else 'infinity'::timestamptz
         end,
         updated_at = now()
   where id = p_conversation_id
   returning * into v_conv;

  insert into public.conversation_assignment_events
    (organization_id, conversation_id, from_user_id, to_user_id, changed_by, reason)
  values
    (p_organization_id, p_conversation_id, v_from, p_to_user_id, auth.uid(), p_reason);

  return next v_conv;
end;
$$;
revoke execute on function public.fn_conversation_assign(uuid,uuid,uuid,text,uuid,boolean) from public, anon;
grant execute on function public.fn_conversation_assign(uuid,uuid,uuid,text,uuid,boolean) to authenticated, service_role;

create or replace function public.fn_channel_routing_claim(p_org uuid, p_conversation uuid, p_channel uuid, p_user uuid, p_schedule jsonb DEFAULT NULL::jsonb, p_reason text DEFAULT 'routing'::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
declare c public.conversations; pre_contact uuid; member_id uuid; v_policy_id uuid; availability public.attendant_availability; current_load integer; v_somente_online boolean;
begin
 if p_reason not in('routing','handoff') then raise exception 'routing_reason_invalid' using errcode='22023';end if;
 select contact_id into pre_contact from public.conversations where organization_id=p_org and id=p_conversation;
 if not found then return 'conversation_changed';end if;
 perform public.fn_service_lock(p_org,pre_contact);
 perform pg_advisory_xact_lock(hashtextextended(p_org::text||':'||p_user::text,228));
 -- Task9: o trigger de status do canal toca conversas; ordem comum channel -> conversation.
 perform 1 from public.channel_sessions where organization_id=p_org and id=p_channel for share;
 if not found then return 'conversation_changed';end if;
 select * into c from public.conversations where organization_id=p_org and id=p_conversation for no key update;
 if not found or c.contact_id is distinct from pre_contact or c.channel_session_id is distinct from p_channel
  or c.status not in('open','pending','claimed','ai_handling') then return 'conversation_changed';end if;
 if c.assigned_to_user_id is not null then return 'already_assigned';end if;
 select id into member_id from public.user_organizations where organization_id=p_org and user_id=p_user
  and revoked_at is null and role in('agent','manager','admin') for share;
 if not found then return 'candidate_revoked';end if;
 select id into v_policy_id from public.channel_routing_policies where organization_id=p_org and channel_session_id=p_channel;
 if found and not exists(select 1 from public.channel_routing_responsibles r where r.organization_id=p_org and r.policy_id=v_policy_id and r.user_id=p_user)
 then return 'candidate_not_allowed';end if;
 if not public.fn_usuario_atende_canal(p_org,p_user,p_channel) then return 'candidate_not_allowed';end if;
 -- Presença: "Somente responsáveis online" (padrão ligado) exige o plantão; desligada, só capacidade e jornada.
 select coalesce((o.settings->'routing'->>'somente_online')::boolean, true) into v_somente_online
   from public.organizations o where o.id=p_org;
 v_somente_online := coalesce(v_somente_online, true);
 select * into availability from public.attendant_availability where organization_id=p_org and user_id=p_user for share;
 if not found then
  if v_somente_online then return 'capacity_changed';end if;
  availability.capacity := 5; availability.schedule := '{}'::jsonb;
 end if;
 if (v_somente_online and not availability.is_available) or (p_schedule is not null and availability.schedule is distinct from p_schedule)
 then return 'capacity_changed';end if;
 select count(*) into current_load from public.conversations where organization_id=p_org and assigned_to_user_id=p_user and status in('open','pending','claimed','ai_handling');
 if current_load>=availability.capacity then return 'capacity_changed';end if;
 perform public.fn_conversation_assign(p_org,p_conversation,p_user,p_reason,null,true);
 return 'assigned';
end;
$$;
revoke execute on function public.fn_channel_routing_claim(uuid,uuid,uuid,uuid,jsonb,text) from public, anon, authenticated;
grant execute on function public.fn_channel_routing_claim(uuid,uuid,uuid,uuid,jsonb,text) to service_role;

create or replace function public.fn_set_channel_routing(p_org uuid, p_channel uuid, p_users uuid[], p_reset boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
declare v_policy_id uuid; requested_count integer; found_count integer;
begin
 if auth.uid() is null or not public.fn_role_at_least(p_org,'manager') or not public.fn_support_write_allowed(p_org)
 then raise exception 'routing_forbidden' using errcode='42501';end if;
 if not public.fn_session_mfa_proven() then raise exception 'routing_mfa_required' using errcode='42501';end if;
 if exists(select 1 from public.fn_meus_recortes() r where r.organization_id=p_org and r.canais<>'{}' and not p_channel=any(r.canais))
 then raise exception 'routing_channel_not_found' using errcode='P0002';end if;
 if p_users is null or cardinality(p_users)>1000 or array_position(p_users,null) is not null then
  raise exception 'routing_invalid_members' using errcode='22023';end if;
 -- Leitores de claim usam SHARE nesta identidade, inclusive na ausência de policy.
 perform 1 from public.channel_sessions where organization_id=p_org and id=p_channel and archived_at is null for update;
 if not found then raise exception 'routing_channel_not_found' using errcode='P0002';end if;
 if p_reset then
  delete from public.channel_routing_policies where organization_id=p_org and channel_session_id=p_channel;
 else
  select count(distinct x) into requested_count from unnest(p_users) x;
  perform 1 from public.user_organizations where organization_id=p_org and user_id=any(p_users)
   and revoked_at is null and role in('agent','manager','admin') order by user_id for share;
  get diagnostics found_count=row_count;
  if found_count<>requested_count then raise exception 'routing_invalid_members' using errcode='22023';end if;
  insert into public.channel_routing_policies(organization_id,channel_session_id) values(p_org,p_channel)
   on conflict(organization_id,channel_session_id) do update set updated_at=now() returning id into v_policy_id;
  delete from public.channel_routing_responsibles where organization_id=p_org and channel_routing_responsibles.policy_id=v_policy_id;
  insert into public.channel_routing_responsibles(organization_id,policy_id,user_id)
   select p_org,v_policy_id,x from(select distinct unnest(p_users) x) users;
 end if;
 perform public.fn_wake_channel_routing(p_org,p_channel);
 return jsonb_build_object('channel_session_id',p_channel,'policy_id',v_policy_id,
  'mode',case when p_reset then 'legacy_unconfigured' when cardinality(p_users)=0 then 'restricted_empty' else 'restricted' end,
  'user_ids',case when p_reset then '[]'::jsonb else to_jsonb(p_users) end);
end;
$$;
revoke execute on function public.fn_set_channel_routing(uuid,uuid,uuid[],boolean) from public, anon;
grant execute on function public.fn_set_channel_routing(uuid,uuid,uuid[],boolean) to authenticated, service_role;

create or replace function public.fn_reply_action(p_org uuid, p_id uuid, p_revision text, p_action text, p_body text DEFAULT NULL::text, p_feedback text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
declare d public.ai_reply_drafts;contact uuid;jid uuid;a uuid;
begin
 if auth.uid() is null or not public.fn_role_at_least(p_org,'agent') or not public.fn_support_write_allowed(p_org) or not public.fn_session_mfa_proven() then raise exception 'reply_forbidden' using errcode='42501';end if;
 select contact_id,agent_id into contact,a from public.ai_reply_drafts where organization_id=p_org and id=p_id;
 if contact is null then raise exception 'reply_forbidden' using errcode='42501';end if;
 if not exists(select 1 from public.ai_reply_drafts r where r.organization_id=p_org and r.id=p_id and public.fn_sessao_alcanca_conversa(r.conversation_id)) then raise exception 'reply_forbidden' using errcode='42501';end if;
 perform public.fn_service_lock(p_org,contact);
 perform 1 from public.ai_agents where organization_id=p_org and id=a for share;
 perform 1 from public.conversations c join public.ai_reply_drafts r on r.organization_id=c.organization_id and r.conversation_id=c.id where r.organization_id=p_org and r.id=p_id and public.fn_can_view_conversation(c.organization_id,c.assigned_to_user_id) for share of c;
 if not found then raise exception 'reply_forbidden' using errcode='42501';end if;
 select * into d from public.ai_reply_drafts where organization_id=p_org and id=p_id for update;
 if d.status in('approved','sending','sent') and p_action='approve' and d.approved_by=auth.uid() and d.approved_body=p_body then return d.send_job_id;end if;
 if d.revision::text is distinct from p_revision or d.status<>'pending' or not public.fn_reply_context_current(p_org,p_id) then raise exception 'reply_stale' using errcode='PT409';end if;
 if p_action='reject' then
 update public.ai_reply_drafts set status='dismissed',feedback=jsonb_build_object('decision','rejected','reason',left(p_feedback,1000)),revision=revision+1,updated_at=now() where id=p_id and organization_id=p_org;return null;
 elsif p_action='approve' then
 if p_body is null or length(trim(p_body))=0 or length(p_body)>12000 then raise exception 'reply_body_invalid' using errcode='22023';end if;
 jid:=gen_random_uuid();
 insert into public.job_queue(id,organization_id,contact_id,kind,payload,run_after) values(jid,p_org,contact,'approved_reply',jsonb_build_object('draft_id',d.id,'service_boundary',d.service_boundary),now());
 update public.ai_reply_drafts set status='approved',edited_body=p_body,approved_body=p_body,approved_by=auth.uid(),approved_at=now(),approved_support_session_id=case when public.fn_support_context()->>'organization_id'=p_org::text then (public.fn_support_context()->>'id')::uuid else null end,send_job_id=jid,
 feedback=jsonb_build_object('decision',case when p_body is distinct from original_body then 'edited' else 'approved' end,'reason',left(p_feedback,1000),'correction',case when p_body is distinct from original_body then p_body else null end),revision=revision+1,updated_at=now()
 where id=p_id and organization_id=p_org;return jid;
 end if;
 raise exception 'reply_action_invalid' using errcode='22023';
end;$$;
revoke execute on function public.fn_reply_action(uuid,uuid,text,text,text,text) from public, anon;
grant execute on function public.fn_reply_action(uuid,uuid,text,text,text,text) to authenticated, service_role;

create or replace function public.fn_passagem_devolvida(p_organization_id uuid, p_conversation_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $$
declare
  v_fechadas integer;
begin
  -- Mesmo padrão de `fn_conversation_assign`: quando há sessão, ela precisa ser
  -- de um membro `agent`+ da organização. Sem sessão (worker com service key) a
  -- checagem não se aplica — quem tem a chave já tem tudo.
  if auth.uid() is not null
     and not public.fn_role_at_least(p_organization_id, 'agent') then
    raise exception 'caller_not_authorized_for_org'
      using hint = 'caller must be an active agent+ member of the organization';
  end if;

  if not public.fn_sessao_alcanca_conversa(p_conversation_id) then
    return 0;
  end if;

  update public.passagens_de_atendimento
     set reconhecido_em = now()
   where organization_id = p_organization_id
     and conversation_id = p_conversation_id
     and reconhecido_em is null;
  get diagnostics v_fechadas = row_count;

  update public.agent_inbox_items
     set status = 'resolved',
         resolved_at = now()
   where organization_id = p_organization_id
     and kind = 'handoff'
     and ref_kind = 'conversation'
     and ref_id = p_conversation_id
     and status = 'open';

  return v_fechadas;
end;
$$;
revoke execute on function public.fn_passagem_devolvida(uuid,uuid) from public, anon;
grant execute on function public.fn_passagem_devolvida(uuid,uuid) to authenticated, service_role;

create or replace function public.fn_mesclar_contatos(p_organization_id uuid, p_contato_principal uuid, p_contatos_secundarios uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  v_principal public.contacts%rowtype;
  v_esperado integer;
  v_achado integer;
  v_alvo record;
  v_linha record;
  v_movidas integer;
  v_pulados integer;
  v_repontado jsonb := '{}'::jsonb;
  v_nao_repontado jsonb := '{}'::jsonb;
  v_nome text;
  v_apelido text;
  v_nascimento date;
  v_email text;
  v_telefone text;
  v_lid text;
  v_social text;
  v_tags text[];
  v_leads integer := 0;
  v_service_contact uuid;
begin
  if not public.fn_support_write_allowed(p_organization_id) then raise exception 'support_readonly' using errcode='42501'; end if;
  -- 1 · Autorização. Fundir é destrutivo na prática: `manager`, o mesmo piso das
  --     policies de `merge_queue`. Sessão de service role (auth.uid() nulo) não
  --     passa por aqui — quem resolve a org nesse caminho é a rota, de fonte
  --     confiável, nunca do body.
  if auth.uid() is not null
     and not public.fn_role_at_least(p_organization_id, 'manager') then
    raise exception using errcode = '42501', message = 'insufficient_role';
  end if;

  if p_contato_principal is null
     or p_contatos_secundarios is null
     or cardinality(p_contatos_secundarios) = 0
     or p_contato_principal = any(p_contatos_secundarios) then
    raise exception using errcode = '22023', message = 'selecao_de_mesclagem_invalida';
  end if;

  select count(distinct id)::integer into v_esperado
    from unnest(p_contatos_secundarios) as ids(id);
  if v_esperado <> cardinality(p_contatos_secundarios) then
    raise exception using errcode = '22023', message = 'secundario_repetido';
  end if;

  -- A TRAVA DA REGRA "CLIENTES PELA AGENDA" (migration 0262), ANTES DE TODA
  -- OUTRA. O passo 5 reponta `calendar_appointments.contact_id`, e o trigger
  -- desse repontamento pede `pg_advisory_xact_lock_shared(org, 262)` — só que
  -- a esta altura a fusão já segura os contatos (passos 2 e 3).
  -- `fn_definir_cliente_pela_agenda` pega a mesma trava EXCLUSIVA e depois
  -- trava contato por contato. Medido com duas sessões, sem esta linha: a fusão
  -- morria em `deadlock detected` e a rota devolvia 500. Aqui a ordem fica a
  -- mesma das duas funções — a organização primeiro, os contatos depois. Duas
  -- fusões, ou uma fusão e uma marcação, pegam a versão compartilhada e não se
  -- esperam.
  perform pg_catalog.pg_advisory_xact_lock_shared(pg_catalog.hashtextextended(p_organization_id::text, 262));

  -- Mesmo mutex dos atendimentos, ANTES de qualquer row lock.
  for v_service_contact in select distinct id from unnest(array[p_contato_principal]||p_contatos_secundarios) ids(id) order by id loop
    perform public.fn_service_lock(p_organization_id,v_service_contact);
  end loop;
  perform 1 from public.conversations where organization_id=p_organization_id
    and contact_id=any(array[p_contato_principal]||p_contatos_secundarios) order by id for no key update;

  -- Conversa colidente NÃO aborta a fusão. Duas conversas no mesmo
  -- `channel_session_id` é exatamente COMO a duplicata de WhatsApp nasce (dois
  -- cadastros, dois números, o mesmo número de atendimento), então recusar aqui
  -- fecharia o caminho dominante do recurso — medido: o caso ordinário do
  -- `tests/e2e/juntar-contatos-duplicados.spec.ts` virava 409.
  -- Quem trata a colisão é o passo 5: `uniq_conversations_1to1_per_contact_session`
  -- levanta unique_violation, o repontamento cai para linha a linha, a conversa
  -- que não coube FICA na lápide e sai contada em `nao_repontado` — que a rota
  -- devolve e a tela anuncia ("N registro(s) continuaram no cadastro antigo").
  -- Mensagem não se perde: `messages.contact_id` não tem índice único por
  -- contato e passa inteira para o vencedor.

  -- 2 · O principal existe, é desta org, está vivo — e trava até o fim.
  select * into v_principal from public.contacts
   where id = p_contato_principal
     and organization_id = p_organization_id
     and is_merged_into is null
     and is_anonymized = false
   for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'contato_principal_indisponivel';
  end if;

  -- 3 · Os secundários também. `is_anonymized = false` não é zelo: L-04 é
  --     irreversível, e reencaixar a linha anonimizada num contato ativo a
  --     traria de volta ao atendimento pela porta dos fundos.
  perform 1 from public.contacts
   where id = any(p_contatos_secundarios)
     and organization_id = p_organization_id
     and is_merged_into is null
     and is_anonymized = false
   for update;
  get diagnostics v_achado = row_count;
  if v_achado <> v_esperado then
    raise exception using errcode = 'P0002', message = 'contato_secundario_indisponivel';
  end if;

  -- Recorte de permissões: não se funde contato que a pessoa não enxerga. Depois da validação (erro de entrada
  -- continua o mesmo para todos) e antes de qualquer efeito (a lápide é o passo 4).
  if exists (select 1 from unnest(array[p_contato_principal] || p_contatos_secundarios) ids(id)
              where not public.fn_sessao_alcanca_contato(ids.id)) then
    raise exception using errcode = '42501', message = 'insufficient_role';
  end if;

  -- 4 · A LÁPIDE VEM ANTES de tudo. É ela que solta telefone/e-mail/CPF dos
  --     índices únicos parciais para o vencedor poder herdá-los no passo 6.
  update public.contacts
     set is_merged_into = p_contato_principal,
         merged_at = now(),
         updated_at = now()
   where organization_id = p_organization_id
     and id = any(p_contatos_secundarios);

  -- Cadeia: quem já tinha sido mesclado NUM dos secundários passa a apontar para
  -- o vencedor. Sem isto, `is_merged_into` vira uma corrente que a leitura teria
  -- de percorrer, e ninguém percorre.
  update public.contacts
     set is_merged_into = p_contato_principal
   where organization_id = p_organization_id
     and is_merged_into = any(p_contatos_secundarios);

  -- 5 · Reponta TODO ponteiro para os perdedores. A lista sai do catálogo; o
  --     polimórfico entra à mão porque catálogo nenhum o conhece.
  for v_alvo in
    select n.nspname as esquema, c.relname as tabela, a.attname as coluna, ''::text as filtro
      from pg_catalog.pg_constraint co
      join pg_catalog.pg_class c on c.oid = co.conrelid
      join pg_catalog.pg_namespace n on n.oid = c.relnamespace
      -- 0611: a POSIÇÃO da coluna que referencia `contacts.id`. FK COMPOSTA ficava fora do
      -- repontamento, e a ficha do módulo continuava apontando para o contato que SAIU da fusão.
      -- `left join lateral`, não subquery escalar no `ON`: a escalar zerava o laço inteiro.
      left join lateral (
        select k.ord
          from pg_catalog.unnest(co.confkey) with ordinality as k(attnum, ord)
          join pg_catalog.pg_attribute fa
            on fa.attrelid = co.confrelid and fa.attnum = k.attnum
         where fa.attname = 'id'
         limit 1
      ) pos on true
      join pg_catalog.pg_attribute a
        on a.attrelid = co.conrelid
       and a.attnum = co.conkey[coalesce(pos.ord, 1)]
     where co.contype = 'f'
       and co.confrelid = 'public.contacts'::regclass
       and co.conrelid <> 'public.contacts'::regclass
       and c.relkind = 'r'
       and n.nspname = 'public'
    union all
    select 'public', 'crm_lead_links', 'target_id', ' and target_kind = ''contact'''
     where to_regclass('public.crm_lead_links') is not null
    order by 2, 3
  loop
    v_pulados := 0;
    begin
      execute format(
        'update %I.%I set %I = $1 where %I = any($2)%s',
        v_alvo.esquema, v_alvo.tabela, v_alvo.coluna, v_alvo.coluna, v_alvo.filtro
      ) using p_contato_principal, p_contatos_secundarios;
      get diagnostics v_movidas = row_count;
    exception when unique_violation or exclusion_violation then
      -- Colisão REAL e esperada: `uniq_job_queue_one_running_per_contact` deixa
      -- um job 'running' por contato, e os dois lados podem ter um. Em vez de
      -- abortar a fusão inteira por causa de estado efêmero de runtime, reponta
      -- linha a linha e conta quem ficou. Quem fica NÃO vira FK órfã — continua
      -- apontando para a lápide, que existe.
      v_movidas := 0;
      for v_linha in execute format(
        'select ctid as tid from %I.%I where %I = any($1)%s',
        v_alvo.esquema, v_alvo.tabela, v_alvo.coluna, v_alvo.filtro
      ) using p_contatos_secundarios
      loop
        begin
          execute format(
            'update %I.%I set %I = $1 where ctid = $2',
            v_alvo.esquema, v_alvo.tabela, v_alvo.coluna
          ) using p_contato_principal, v_linha.tid;
          v_movidas := v_movidas + 1;
        exception when unique_violation or exclusion_violation then
          v_pulados := v_pulados + 1;
        end;
      end loop;
    end;

    if v_movidas > 0 then
      v_repontado := v_repontado
        || jsonb_build_object(v_alvo.tabela || '.' || v_alvo.coluna, v_movidas);
    end if;
    if v_pulados > 0 then
      v_nao_repontado := v_nao_repontado
        || jsonb_build_object(v_alvo.tabela || '.' || v_alvo.coluna, v_pulados);
    end if;
  end loop;

  -- 6 · O principal MANDA; o que ele não tem, vem dos perdedores. Nunca o
  --     contrário: sobrescrever o que o atendente digitou seria fusão com
  --     surpresa, e fusão não tem desfazer.
  select c.name into v_nome from public.contacts c
   where c.id = any(p_contatos_secundarios) and c.name is not null
   order by c.created_at, c.id limit 1;
  select c.display_name into v_apelido from public.contacts c
   where c.id = any(p_contatos_secundarios) and c.display_name is not null
   order by c.created_at, c.id limit 1;
  select c.birthdate into v_nascimento from public.contacts c
   where c.id = any(p_contatos_secundarios) and c.birthdate is not null
   order by c.created_at, c.id limit 1;
  select c.email into v_email from public.contacts c
   where c.id = any(p_contatos_secundarios) and c.email is not null
   order by c.created_at, c.id limit 1;
  select c.phone_number into v_telefone from public.contacts c
   where c.id = any(p_contatos_secundarios) and c.phone_number is not null
   order by c.created_at, c.id limit 1;
  -- `wa_identity`/`wa_lid` são GERADAS: o que se herda é a origem delas. Sem
  -- isto o WhatsApp do perdedor fica órfão — `fn_upsert_wa_contact` filtra
  -- `is_merged_into is null`, não acharia mais ninguém e criaria um contato
  -- novo na mensagem seguinte, refazendo a duplicata que acabou de ser desfeita.
  select c.source_metadata->>'waha_lid' into v_lid from public.contacts c
   where c.id = any(p_contatos_secundarios)
     and c.source_metadata->>'waha_lid' is not null
   order by c.created_at, c.id limit 1;
  -- A identidade social é a MESMA razão do `waha_lid`, pelo lado de quem fala
  -- por rede social: com o #1444 `upsertSocialContact` filtra
  -- `is_merged_into is null`, então sem herdar a identidade a próxima DM daquela
  -- pessoa não acha ficha viva com esta identidade e abre uma nova — refazendo a
  -- duplicata que a fusão acabou de desfazer (issue #1455). O índice
  -- `contacts_org_social_identity_unique` é parcial em `is_merged_into is null`,
  -- então o único conflito possível é com um TERCEIRO contato vivo.
  select c.social_identity into v_social from public.contacts c
   where c.id = any(p_contatos_secundarios)
     and c.social_identity is not null
   order by c.created_at, c.id limit 1;

  -- Guardas de unicidade. A lápide já tirou os perdedores dos índices parciais,
  -- então o que sobrar aqui é conflito com um TERCEIRO contato vivo — e nesse
  -- caso o vencedor simplesmente não herda o campo. Falhar a fusão inteira por
  -- causa de um e-mail seria perder o repontamento que já valeu a pena.
  if v_email is not null and exists (
    select 1 from public.contacts o
     where o.organization_id = p_organization_id and o.is_merged_into is null
       and o.id <> p_contato_principal and o.email_normalized = lower(btrim(v_email))
  ) then v_email := null; end if;
  if v_telefone is not null and exists (
    select 1 from public.contacts o
     where o.organization_id = p_organization_id and o.is_merged_into is null
       and o.id <> p_contato_principal and o.phone_number = v_telefone
  ) then v_telefone := null; end if;
  if v_lid is not null and exists (
    select 1 from public.contacts o
     where o.organization_id = p_organization_id and o.is_merged_into is null
       and o.id <> p_contato_principal and o.wa_lid = v_lid
  ) then v_lid := null; end if;
  if v_social is not null and exists (
    select 1 from public.contacts o
     where o.organization_id = p_organization_id and o.is_merged_into is null
       and o.id <> p_contato_principal and o.social_identity = v_social
  ) then v_social := null; end if;

  select coalesce(array_agg(distinct t), '{}'::text[]) into v_tags
    from (
      select unnest(c.tags) as t from public.contacts c
       where c.organization_id = p_organization_id
         and (c.id = p_contato_principal or c.id = any(p_contatos_secundarios))
    ) as todas;

  -- CPF e `consent` NÃO são herdados, de propósito. CPF é um PAR
  -- (`cpf_encrypted` + `cpf_hash`) preso por check constraint e criptografado
  -- com a chave da instalação — mover metade quebra a linha. `consent` é
  -- registro legal do que AQUELA pessoa autorizou; herdar um "granted_at" de
  -- outro cadastro fabricaria consentimento. Falha fechada nos dois.
  update public.contacts set
    name = coalesce(name, v_nome),
    display_name = coalesce(display_name, v_apelido),
    birthdate = coalesce(birthdate, v_nascimento),
    email = coalesce(email, v_email),
    phone_number = coalesce(phone_number, v_telefone),
    social_identity = coalesce(social_identity, v_social),
    tags = v_tags,
    last_activity_at = greatest(
      last_activity_at,
      (select max(c.last_activity_at) from public.contacts c
        where c.id = any(p_contatos_secundarios))
    ),
    source_metadata = (
      case when source_metadata->>'waha_lid' is null and v_lid is not null
        then source_metadata || jsonb_build_object('waha_lid', v_lid)
        else source_metadata end
    )
      - case when coalesce(phone_number, v_telefone) is not null
             then 'telefone_em_conflito' else '' end
      || jsonb_build_object(
           'mesclado_de',
           coalesce(source_metadata->'mesclado_de', '[]'::jsonb)
             || to_jsonb(p_contatos_secundarios),
           'mesclado_em', to_jsonb(now())
         ),
    updated_at = now()
  where id = p_contato_principal and organization_id = p_organization_id;

  -- 7 · A fusão aparece na timeline de cada negócio que o vencedor passou a ter.
  --     `crm_lead_activities.lead_id` é NOT NULL — contato sem negócio nenhum
  --     não tem onde escrever, e para esse caso quem guarda o rastro é o
  --     `api_audit_log` que a rota emite, sempre.
  insert into public.crm_lead_activities
    (organization_id, lead_id, contact_id, source_module, source_id, type,
     payload, metadata, performed_at, performed_by_user_id)
  select p_organization_id, l.id, p_contato_principal, 'crm', p_contato_principal,
         'contacts_merged',
         jsonb_build_object(
           'contatos_mesclados', to_jsonb(p_contatos_secundarios),
           'repontado', v_repontado,
           'nao_repontado', v_nao_repontado
         ),
         '{}'::jsonb, now(), auth.uid()
    from public.crm_leads l
   where l.organization_id = p_organization_id
     and l.contact_id = p_contato_principal;
  get diagnostics v_leads = row_count;

  return jsonb_build_object(
    'contato_id', p_contato_principal,
    'contatos_mesclados', to_jsonb(p_contatos_secundarios),
    'repontado', v_repontado,
    'nao_repontado', v_nao_repontado,
    'atividades_emitidas', v_leads
  );
end;
$$;
revoke execute on function public.fn_mesclar_contatos(uuid,uuid,uuid[]) from public, anon;
grant execute on function public.fn_mesclar_contatos(uuid,uuid,uuid[]) to authenticated, service_role;

create or replace function public.fn_push_inscricoes_que_veem_a_conversa(p_org uuid, p_conversation uuid)
 RETURNS TABLE(id uuid, user_id uuid, endpoint text, p256dh text, auth text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
#variable_conflict use_column
declare
  v_assigned uuid;
  v_user uuid;
  v_claims text := current_setting('request.jwt.claims', true);
  v_claim text := current_setting('request.jwt.claim', true);
  v_sub text := current_setting('request.jwt.claim.sub', true);
begin
  select c.assigned_to_user_id into v_assigned
    from public.conversations c
   where c.id = p_conversation and c.organization_id = p_org;
  if not found then
    return;
  end if;

  -- auth.uid()/auth.jwt() leem estas três; só `claims` carrega o inscrito.
  perform set_config('request.jwt.claim', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  for v_user in
    select distinct s.user_id from public.push_subscriptions s where s.organization_id = p_org
     order by s.user_id
  loop
    perform set_config('request.jwt.claims', jsonb_build_object('sub', v_user)::text, true);
    if public.fn_can_view_conversation(p_org, v_assigned)
       and public.fn_recorte_alcanca_conversa(v_user, p_conversation) then
      return query
        select s.id, s.user_id, s.endpoint, s.p256dh, s.auth
          from public.push_subscriptions s
         where s.organization_id = p_org and s.user_id = v_user;
    end if;
  end loop;

  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
  perform set_config('request.jwt.claim', coalesce(v_claim, ''), true);
  perform set_config('request.jwt.claim.sub', coalesce(v_sub, ''), true);
end;
$$;
revoke execute on function public.fn_push_inscricoes_que_veem_a_conversa(uuid,uuid) from public, anon, authenticated;
grant execute on function public.fn_push_inscricoes_que_veem_a_conversa(uuid,uuid) to service_role;

create or replace function public.decrypt_cpf(p_contact_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'extensions', 'pg_temp'
AS $$
declare
  v_cipher bytea;
  v_org    uuid;
begin
  select cpf_encrypted, organization_id into v_cipher, v_org
    from public.contacts where id = p_contact_id;

  -- Guardas na MESMA ordem da 0240 (#754): null, depois o piso medido, depois a
  -- cara de pacote PGP, e só então decifra — `get_byte` em bytea vazio estoura.
  -- `contacts.cpf_encrypted` é nullable (não há linha de enfeite), mas cifra nova
  -- carrega guarda nova: é o que a catraca `credencial-de-enfeite` cobra.
  -- (As guardas do ciphertext foram para depois da autorização: antes, quem não podia ler distinguia contato
  -- com CPF de contato sem CPF pela mensagem de erro.)

  -- Tenancy: só quem pertence à organização do contato (ou platform admin).
  -- `fn_user_org_ids()` devolve SETOF uuid — a spec 02 escrevia
  -- `x.organization_id`, que não compila contra a assinatura real.
  if not exists (
    select 1 from public.fn_user_org_ids() o where o = v_org
  ) and not public.fn_is_platform_admin() then
    raise exception 'forbidden_org';
  end if;

  -- Papel: a mesma régua de getContactHandler (manager+), conferida também
  -- dentro da função, como fazem as funções irmãs.
  if not public.fn_role_at_least(v_org, 'manager') and not public.fn_is_platform_admin() then
    raise exception 'forbidden_role';
  end if;

  if not public.fn_sessao_alcanca_contato(p_contact_id) then
    raise exception 'forbidden_contact';
  end if;

  if v_cipher is null then return null; end if;
  if octet_length(v_cipher) < 66 then
    raise exception 'cpf_ciphertext_invalido';
  end if;
  if get_byte(v_cipher, 0) < 128 then
    raise exception 'cpf_ciphertext_invalido';
  end if;

  -- Audit antes do plaintext: decrypt sem rastro é decrypt que a LGPD não vê.
  insert into public.api_audit_log
    (organization_id, actor_user_id, action, resource_type, resource_id, metadata)
  values
    (v_org, auth.uid(), 'contact.cpf_decrypted', 'contact', p_contact_id,
     jsonb_build_object('purpose', current_setting('app.decrypt_purpose', true)));

  return pgp_sym_decrypt(v_cipher, private.fn_cpf_key());
end$$;
revoke execute on function public.decrypt_cpf(uuid) from public, anon;
grant execute on function public.decrypt_cpf(uuid) to authenticated, service_role;

do $$
begin
  perform public.fn_aplicar_recorte_de_permissoes();
  perform public.fn_aplicar_travas_de_suporte();
end;
$$;

notify pgrst, 'reload schema';
