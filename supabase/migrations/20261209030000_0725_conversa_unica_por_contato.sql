-- manifest: conversa 1:1 de WhatsApp passa a ser única por contato (não mais por contato+número); funde as duplicatas e a mensagem que chega por outro número troca a conexão de envio da conversa
--
-- Antes: uma conversa por (organização, contato, channel_session_id). O mesmo
-- cliente falando com dois números da empresa virava duas conversas no Inbox.
-- Agora: uma conversa de WhatsApp por contato. `conversations.channel_session_id`
-- passa a ser "a conexão de envio atual"; cada mensagem guarda a sua em
-- `messages.channel_session_id`, que é o que mostra a troca no histórico.
--
-- Redes sociais (provider `zernio_social`) ficam como estavam: uma conversa por
-- sessão, pelo índice antigo, que continua de pé. A rede só é conhecida depois
-- da RPC (a ingestão do Zernio troca `channel` logo em seguida), então a linha
-- nasce com `instagram` provisório para nunca cair no índice do WhatsApp.
--
-- Fusão (idempotente: sem duplicata, não faz nada):
--   sobrevivente = a conversa com a mensagem mais recente do grupo;
--   toda FK para conversations(id) é repontada, com a lista tirada do catálogo;
--   a linha filha que colide com um índice único do lado da sobrevivente sai
--   (SET NULL quando a FK é SET NULL) — é o que o cascade faria ao apagar a
--   duplicata, só que sem perder o resto.

do $$
declare
  r record;
  x record;
  v_mapa constant text :=
    '(select id as dup, first_value(id) over (partition by organization_id, contact_id'
    || ' order by last_message_at desc nulls last, created_at desc, id desc) as keep'
    || ' from public.conversations where is_group = false and channel = ''whatsapp'')';
begin
  if not exists (
    select 1 from public.conversations where is_group = false and channel = 'whatsapp'
    group by organization_id, contact_id having count(*) > 1
  ) then
    return;
  end if;

  -- A sobrevivente herda os não lidos e as marcas de tempo do grupo.
  execute 'update public.conversations s set
       unread_count_for_assignee = g.unread,
       last_inbound_at  = g.ult_in,
       last_outbound_at = g.ult_out
     from (select m.keep,
                  sum(c.unread_count_for_assignee) as unread,
                  max(c.last_inbound_at) as ult_in,
                  max(c.last_outbound_at) as ult_out
             from ' || v_mapa || ' m join public.conversations c on c.id = m.dup
            group by m.keep having count(*) > 1) g
    where s.id = g.keep';

  for r in
    select co.conrelid::regclass as tabela,
           a.attname as coluna,
           co.confdeltype as ao_apagar
      from pg_catalog.pg_constraint co
      join pg_catalog.pg_attribute a
        on a.attrelid = co.conrelid
       and a.attnum = co.conkey[array_position(co.confkey, (
             select attnum from pg_catalog.pg_attribute
              where attrelid = 'public.conversations'::regclass and attname = 'id'))]
     where co.contype = 'f'
       and co.confrelid = 'public.conversations'::regclass
       and co.conrelid <> 'public.conversations'::regclass
  loop
    begin
      execute format(
        'update %s t set %I = m.keep from %s m where t.%I = m.dup and m.dup <> m.keep',
        r.tabela, r.coluna, v_mapa, r.coluna);
    exception when unique_violation then
      for x in execute format(
        'select t.ctid as linha, m.keep from %s t join %s m on t.%I = m.dup where m.dup <> m.keep',
        r.tabela, v_mapa, r.coluna)
      loop
        begin
          execute format('update %s set %I = $1 where ctid = $2', r.tabela, r.coluna)
            using x.keep, x.linha;
        exception when unique_violation then
          if r.ao_apagar = 'n' then
            execute format('update %s set %I = null where ctid = $1', r.tabela, r.coluna) using x.linha;
          else
            execute format('delete from %s where ctid = $1', r.tabela) using x.linha;
          end if;
        end;
      end loop;
    end;
  end loop;

  execute 'delete from public.conversations c using ' || v_mapa
    || ' m where c.id = m.dup and m.dup <> m.keep';
end $$;

create unique index if not exists uniq_conversations_1to1_whatsapp_per_contact
  on public.conversations (organization_id, contact_id)
  where is_group = false and channel = 'whatsapp';

create or replace function public.fn_upsert_wa_conversation(
  p_org uuid, p_contact uuid, p_session uuid
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_provider text;
begin
  select provider into v_provider from public.channel_sessions
   where id = p_session and organization_id = p_org;
  if v_provider = 'zernio_social' then
    insert into public.conversations (organization_id, contact_id, channel_session_id, channel, status, is_group, unread_count_for_assignee, metadata)
    values (p_org, p_contact, p_session, 'instagram', 'open', false, 0, '{}'::jsonb)
    on conflict (organization_id, contact_id, channel_session_id) where is_group = false
    do update set updated_at = now()
    returning id into v_id;
    return v_id;
  end if;
  insert into public.conversations (organization_id, contact_id, channel_session_id, channel, status, is_group, unread_count_for_assignee, metadata)
  values (p_org, p_contact, p_session, 'whatsapp', 'open', false, 0, '{}'::jsonb)
  on conflict (organization_id, contact_id) where is_group = false and channel = 'whatsapp'
  do update set channel_session_id = excluded.channel_session_id, updated_at = now()
  returning id into v_id;
  return v_id;
end; $$;

revoke execute on function public.fn_upsert_wa_conversation(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.fn_upsert_wa_conversation(uuid, uuid, uuid) to service_role;

create or replace function public.fn_service_begin(p_org uuid,p_contact uuid,p_session uuid default null,p_observed jsonb default null)
returns jsonb language plpgsql security definer set search_path=public as $$
declare c public.conversations; sid uuid; v_provider text; v_ativa boolean;
begin
 perform public.fn_service_lock(p_org,p_contact);
 if not exists(select 1 from public.contacts where id=p_contact and organization_id=p_org and not is_anonymized and is_merged_into is null) then
  raise exception 'service_contact_not_found' using errcode='P0002'; end if;
 if p_session is not null then
  select provider,(archived_at is null) into v_provider,v_ativa from public.channel_sessions where id=p_session and organization_id=p_org;
 end if;
 select * into c from public.conversations where organization_id=p_org and contact_id=p_contact and not is_group
  and (p_session is null or channel_session_id=p_session
       or (v_provider is not null and v_provider<>'zernio_social' and channel='whatsapp'))
  order by last_message_at desc nulls last,created_at desc limit 1 for no key update;
 if p_observed is not null then
   if p_observed->>'organization_id' is distinct from p_org::text or p_observed->>'contact_id' is distinct from p_contact::text then
     raise exception 'service_scope_mismatch' using errcode='23503'; end if;
   if c.id is null then
     if p_observed->>'absent' is distinct from 'true' then raise exception 'service_stale' using errcode='PT409'; end if;
   elsif public.fn_service_boundary(p_org,c.id) is distinct from p_observed then
     raise exception 'service_stale' using errcode='PT409';
   end if;
 end if;
 if c.id is not null then
   if c.status in ('closed','resolved','archived') then
     c:=public.fn_service_status(p_org,c.id,'open',c.service_revision);
   end if;
   if exists(select 1 from public.demandas where id=c.current_demanda_id and organization_id=p_org and fechada_em is not null) then
     update public.conversations set service_revision=service_revision+1,current_demanda_id=null,service_started_at=clock_timestamp()
      where id=c.id and organization_id=p_org returning * into c;
   end if;
   if c.service_started_at is null then
     update public.conversations set service_revision=service_revision+1,service_started_at=clock_timestamp()
      where id=c.id and organization_id=p_org returning * into c;
   end if;
   if v_ativa and c.channel_session_id is distinct from p_session then
     update public.conversations set channel_session_id=p_session
      where id=c.id and organization_id=p_org returning * into c;
   end if;
   return public.fn_service_boundary(p_org,c.id);
 end if;
 select id,provider into sid,v_provider from public.channel_sessions where organization_id=p_org and archived_at is null
  and (p_session is null or id=p_session) order by (status='WORKING') desc,created_at limit 1;
 if sid is null then raise exception 'service_channel_not_found' using errcode='P0002'; end if;
 insert into public.conversations(organization_id,contact_id,channel_session_id,status,is_group,channel,service_started_at)
  values(p_org,p_contact,sid,'open',false,case when v_provider='zernio_social' then 'instagram' else 'whatsapp' end,clock_timestamp()) returning * into c;
 return public.fn_service_boundary(p_org,c.id);
end; $$;

revoke execute on function public.fn_service_begin(uuid,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.fn_service_begin(uuid,uuid,uuid,jsonb) to service_role;
