-- manifest: **Recorte de permissões mais rápido.** As policies de `conversations`, `crm_leads` e `contacts` deixam de chamar `fn_alcanca_dono` por linha (o `set search_path` a impede de ser embutida) e a carteira de contatos vira um conjunto calculado uma vez. Mesmo resultado; só muda quem tem departamento ou ajuste.
--
-- Forward-fix da 0751 (já aplicada; não se edita). Medido com 20 mil contatos e conversas, pessoa com recorte:
-- inbox ~95 -> ~33 ms; busca de contatos (`ilike` + `order by name limit 50`) ~310 -> ~100 ms. Quem não tem recorte
-- passa pelo atalho `fn_orgs_sem_recorte()` como antes.
--
-- POR QUE O CASE ESTÁ ESCRITO EM CADA LUGAR: `fn_alcanca_dono` precisa de `set search_path` (o security advisor do
-- Supabase reprova função sem ele, e `tests/invariants/avisos-do-security-advisor.test.ts` também), e função com
-- `set` não é embutida pelo planejador: vira uma chamada por linha (~9 µs). Nas policies, que rodam por linha, a regra
-- vai escrita direto. A função continua para as consultas de uma linha só. As duas formas têm de dizer a mesma coisa:
-- `tests/invariants/permissoes-departamentos.test.ts` compara.
--
-- CONTATO PELA CARTEIRA: antes era `exists (fn_meus_recortes() ...)` por linha de `contacts`, mais um `not in` de
-- "fora dos meus canais". Agora é um conjunto só, `fn_contatos_pela_carteira()`, calculado uma vez por consulta.

create or replace function public.fn_contatos_por_item_do_recorte()
returns setof uuid language sql stable security definer set search_path = public rows 100 as $$
  select c.contact_id from public.conversations c join public.fn_meus_recortes() r on r.organization_id = c.organization_id
   where (r.canais = '{}' or c.channel_session_id = any (r.canais))
     and case r.conversas when 'todos' then true
           when 'departamento' then c.assigned_to_user_id is null or c.assigned_to_user_id = r.eu or c.assigned_to_user_id = any (r.colegas)
           when 'meus' then c.assigned_to_user_id is null or c.assigned_to_user_id = r.eu
           when 'somente_meus' then coalesce(c.assigned_to_user_id = r.eu, false) else false end
  union
  select l.contact_id from public.crm_leads l join public.fn_meus_recortes() r on r.organization_id = l.organization_id
   where l.contact_id is not null and (r.funis = '{}' or l.pipeline_id = any (r.funis))
     and case r.negocios when 'todos' then true
           when 'departamento' then l.owner_user_id is null or l.owner_user_id = r.eu or l.owner_user_id = any (r.colegas)
           when 'meus' then l.owner_user_id is null or l.owner_user_id = r.eu
           when 'somente_meus' then coalesce(l.owner_user_id = r.eu, false) else false end;
$$;
revoke execute on function public.fn_contatos_por_item_do_recorte() from public, anon;
grant execute on function public.fn_contatos_por_item_do_recorte() to authenticated, service_role;

create or replace function public.fn_contatos_pela_carteira()
returns setof uuid language sql stable security definer set search_path = public rows 100 as $$
  select k.id from public.contacts k join public.fn_meus_recortes() r on r.organization_id = k.organization_id
   where case r.contatos when 'todos' then true
           when 'departamento' then k.carteira_user_id is null or k.carteira_user_id = r.eu or k.carteira_user_id = any (r.colegas)
           when 'meus' then k.carteira_user_id is null or k.carteira_user_id = r.eu
           when 'somente_meus' then coalesce(k.carteira_user_id = r.eu, false) else false end
  except
  select public.fn_contatos_fora_dos_meus_canais();
$$;
revoke execute on function public.fn_contatos_pela_carteira() from public, anon;
grant execute on function public.fn_contatos_pela_carteira() to authenticated, service_role;
-- Só as funções acima a chamam; como RPC listava ids de contatos que a pessoa não vê (risco residual da spec 23).
revoke execute on function public.fn_contatos_fora_dos_meus_canais() from public, anon, authenticated;

create or replace function public.fn_sessao_alcanca_contato(p_contato uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is null or public.fn_is_platform_admin()
      or exists (select 1 from public.contacts k
                  where k.id = p_contato and k.organization_id in (select public.fn_orgs_sem_recorte()))
      or p_contato in (select public.fn_contatos_por_item_do_recorte())
      or p_contato in (select public.fn_contatos_pela_carteira());
$$;
revoke execute on function public.fn_sessao_alcanca_contato(uuid) from public, anon, authenticated;
grant execute on function public.fn_sessao_alcanca_contato(uuid) to service_role;

drop policy if exists recorte_permissoes on public.contacts;
create policy recorte_permissoes on public.contacts as restrictive for all to authenticated
  using (
    organization_id in (select public.fn_orgs_sem_recorte())
    or (select public.fn_is_platform_admin())
    or id in (select public.fn_contatos_por_item_do_recorte())
    or id in (select public.fn_contatos_pela_carteira())
  );

drop policy if exists recorte_permissoes on public.conversations;
create policy recorte_permissoes on public.conversations as restrictive for all to authenticated
  using (
    organization_id in (select public.fn_orgs_sem_recorte())
    or (select public.fn_is_platform_admin())
    or otis_user_id = (select auth.uid())
    or exists (select 1 from public.fn_meus_recortes() r
                where r.organization_id = conversations.organization_id
                  and (r.canais = '{}' or conversations.channel_session_id = any (r.canais))
                  and case r.conversas when 'todos' then true
                        when 'departamento' then conversations.assigned_to_user_id is null or conversations.assigned_to_user_id = r.eu or conversations.assigned_to_user_id = any (r.colegas)
                        when 'meus' then conversations.assigned_to_user_id is null or conversations.assigned_to_user_id = r.eu
                        when 'somente_meus' then coalesce(conversations.assigned_to_user_id = r.eu, false) else false end)
  );
drop policy if exists conversations_select_recorte on public.conversations;
create policy conversations_select_recorte on public.conversations for select to authenticated
  using (exists (select 1 from public.fn_meus_recortes() r
                  where r.organization_id = conversations.organization_id
                    and case r.conversas when 'todos' then true
                          when 'departamento' then conversations.assigned_to_user_id is null or conversations.assigned_to_user_id = r.eu or conversations.assigned_to_user_id = any (r.colegas)
                          when 'meus' then conversations.assigned_to_user_id is null or conversations.assigned_to_user_id = r.eu
                          when 'somente_meus' then coalesce(conversations.assigned_to_user_id = r.eu, false) else false end));

drop policy if exists recorte_permissoes on public.crm_leads;
create policy recorte_permissoes on public.crm_leads as restrictive for all to authenticated
  using (
    organization_id in (select public.fn_orgs_sem_recorte())
    or (select public.fn_is_platform_admin())
    or exists (select 1 from public.fn_meus_recortes() r
                where r.organization_id = crm_leads.organization_id
                  and (r.funis = '{}' or crm_leads.pipeline_id = any (r.funis))
                  and case r.negocios when 'todos' then true
                        when 'departamento' then crm_leads.owner_user_id is null or crm_leads.owner_user_id = r.eu or crm_leads.owner_user_id = any (r.colegas)
                        when 'meus' then crm_leads.owner_user_id is null or crm_leads.owner_user_id = r.eu
                        when 'somente_meus' then coalesce(crm_leads.owner_user_id = r.eu, false) else false end)
  );
drop policy if exists crm_leads_select_recorte on public.crm_leads;
create policy crm_leads_select_recorte on public.crm_leads for select to authenticated
  using (exists (select 1 from public.fn_meus_recortes() r
                  where r.organization_id = crm_leads.organization_id
                    and case r.negocios when 'todos' then true
                          when 'departamento' then crm_leads.owner_user_id is null or crm_leads.owner_user_id = r.eu or crm_leads.owner_user_id = any (r.colegas)
                          when 'meus' then crm_leads.owner_user_id is null or crm_leads.owner_user_id = r.eu
                          when 'somente_meus' then coalesce(crm_leads.owner_user_id = r.eu, false) else false end));
