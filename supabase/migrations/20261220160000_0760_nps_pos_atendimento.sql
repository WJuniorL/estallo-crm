-- manifest: NPS pós-atendimento: nps_configuracoes e nps_pesquisas (só do servidor), fn_nps_interpretar_resposta, gatilho BEFORE INSERT que captura a nota/motivo sem reabrir a conversa, fn_emit_message_event deixa de emitir message.received para a resposta do NPS, fn_nps_candidatas e fn_nps_resumo, kind nps_detrator na Central e anonimização do motivo
-- 0760 — NPS pós-atendimento.
--
-- A pesquisa é enviada depois que a conversa FECHA e a resposta do cliente é
-- capturada ANTES de reabri-la: sem isso, o "9" do cliente reabria o
-- atendimento, abria uma demanda nova e acordava o agente de IA.
--
-- COMO A CAPTURA FUNCIONA. `trg_nps_captura_resposta` (BEFORE INSERT em
-- `messages`, só inbound) procura uma pesquisa aguardando resposta nesta
-- conversa. Se a mensagem é a nota (ou o motivo), grava o resultado e marca a
-- linha: `service_revision` preenchido faz `fn_service_inbound` sair cedo (ele
-- só age com `service_revision is null`) e `metadata.nps` faz
-- `fn_emit_message_event` e o TypeScript de pós-entrada ignorarem a mensagem.
-- Qualquer outra coisa EXPIRA a pesquisa e segue o fluxo normal: reabre.
--
-- O gatilho dispara também em reentrega duplicada (o INSERT cai em 23505
-- depois): por isso ele sai cedo quando já existe mensagem com o mesmo
-- `(organization_id, external_id)`, senão o "2" reentregue viraria o motivo.
--
-- As duas tabelas são SÓ DO SERVIDOR (molde da 0756): RLS ligada, nenhum grant
-- a anon/authenticated. A API filtra por `organization_id` da sessão.
--
-- Idempotente: create ... if not exists, create or replace, drop ... if exists.

-- ── Configuração por organização ───────────────────────────────────────────
create table if not exists public.nps_configuracoes (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  habilitada boolean not null default false,
  habilitada_em timestamptz,
  publico text not null default 'humano' check (publico in ('humano', 'ia', 'todos')),
  atraso_minutos integer not null default 15 check (atraso_minutos between 1 and 1440),
  expira_em_horas integer not null default 24 check (expira_em_horas between 1 and 168),
  intervalo_dias_por_contato integer not null default 30 check (intervalo_dias_por_contato between 0 and 365),
  texto_pergunta text not null default 'Como foi o seu atendimento? Responda com uma nota de 0 a 10, sendo 0 muito ruim e 10 excelente.'
    check (char_length(texto_pergunta) between 1 and 500),
  pedir_motivo boolean not null default true,
  motivo_abaixo_de integer not null default 7 check (motivo_abaixo_de between 1 and 10),
  texto_motivo text not null default 'Obrigado pela sua nota. O que podemos melhorar?'
    check (char_length(texto_motivo) between 1 and 500),
  agradecer boolean not null default true,
  texto_agradecimento text not null default 'Obrigado pela sua avaliação!'
    check (char_length(texto_agradecimento) between 1 and 500),
  avisar_ao_expirar boolean not null default false,
  texto_expiracao text not null default 'Tudo bem, encerramos a pesquisa por aqui. Obrigado pelo seu tempo!'
    check (char_length(texto_expiracao) between 1 and 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ── Uma pesquisa por atendimento: (conversa, service_revision) ──────────────
create table if not exists public.nps_pesquisas (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  contact_id uuid not null references public.contacts(id) on delete restrict,
  service_revision bigint not null,
  tipo_atendimento text not null check (tipo_atendimento in ('humano', 'ia')),
  atendente_user_id uuid references auth.users(id) on delete set null,
  ai_agent_id uuid references public.ai_agents(id) on delete set null,
  channel_session_id uuid references public.channel_sessions(id) on delete set null,
  estado text not null default 'enviando'
    check (estado in ('enviando', 'aguardando_nota', 'aguardando_motivo', 'respondida', 'expirada', 'falhou')),
  expirada_por text
    check (expirada_por is null or expirada_por in ('prazo', 'outra_mensagem', 'revisao_mudou', 'janela_fechada')),
  nota smallint check (nota is null or nota between 0 and 10),
  motivo text check (motivo is null or char_length(motivo) <= 4000),
  pergunta_message_id uuid references public.messages(id) on delete set null,
  enviada_em timestamptz,
  prazo_ate timestamptz,
  nota_em timestamptz,
  respondida_em timestamptz,
  aviso_expiracao_enviado_em timestamptz,
  -- Carimbos de "já enviei": gravados ANTES do envio (envio em dobro é pior que não-envio).
  motivo_pedido_em timestamptz,
  agradecimento_enviado_em timestamptz,
  aviso_detrator_em timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint nps_pesquisas_um_por_atendimento unique (organization_id, conversation_id, service_revision)
);

-- O gatilho de captura consulta isto a cada mensagem recebida.
create index if not exists nps_pesquisas_aguardando_idx
  on public.nps_pesquisas (conversation_id)
  where estado in ('aguardando_nota', 'aguardando_motivo');
-- O intervalo por contato só olha as respondidas.
create index if not exists nps_pesquisas_respondida_do_contato_idx
  on public.nps_pesquisas (organization_id, contact_id, respondida_em desc)
  where estado = 'respondida';
create index if not exists nps_pesquisas_periodo_idx
  on public.nps_pesquisas (organization_id, enviada_em desc);

drop trigger if exists trg_nps_configuracoes_updated_at on public.nps_configuracoes;
create trigger trg_nps_configuracoes_updated_at
  before update on public.nps_configuracoes
  for each row execute function public.fn_set_updated_at();
drop trigger if exists trg_nps_pesquisas_updated_at on public.nps_pesquisas;
create trigger trg_nps_pesquisas_updated_at
  before update on public.nps_pesquisas
  for each row execute function public.fn_set_updated_at();

alter table public.nps_configuracoes enable row level security;
alter table public.nps_pesquisas enable row level security;
revoke all on public.nps_configuracoes from anon, authenticated;
revoke all on public.nps_pesquisas from anon, authenticated;
grant select, insert, update, delete on public.nps_configuracoes to service_role;
grant select, insert, update, delete on public.nps_pesquisas to service_role;

-- ── Reconhecer a nota dentro da frase ───────────────────────────────────────
-- Vale quando a mensagem NÃO tem "?" e contém EXATAMENTE UM número, inteiro de
-- 0 a 10 (sem zero à esquerda). O que vem DEPOIS do número é o motivo escrito
-- na própria mensagem ("10, porque vocês são simpáticos" → 10 / "porque vocês
-- são simpáticos"). A regra é espelhada em lib/nps/interpretar.ts e as duas
-- leem a MESMA tabela de casos (lib/nps/casos-de-resposta.json).
--
-- ⚠️ `[^0-9]*[0-9]+` e não `.*?[0-9]+`: o quantificador não guloso contagia o
-- resto da expressão no regex do Postgres e `[0-9]+` passaria a casar um dígito.
create or replace function public.fn_nps_interpretar_resposta(p_texto text)
returns jsonb
language plpgsql
immutable
set search_path = public
as $$
declare
  v_tokens text[];
  v_resto text;
begin
  if p_texto is null or position('?' in p_texto) > 0 then
    return null;
  end if;
  select coalesce(array_agg(m[1]), '{}') into v_tokens
    from regexp_matches(p_texto, '([0-9]+)', 'g') as m;
  if cardinality(v_tokens) <> 1 or v_tokens[1] !~ '^(10|[0-9])$' then
    return null;
  end if;
  v_resto := regexp_replace(p_texto, '^[^0-9]*[0-9]+', '');
  v_resto := regexp_replace(v_resto, '^[[:space:],.;:!)–—-]+', '');
  v_resto := regexp_replace(v_resto, '[[:space:]]+$', '');
  return jsonb_build_object('nota', v_tokens[1]::integer, 'resto', v_resto);
end;
$$;
revoke execute on function public.fn_nps_interpretar_resposta(text) from public, anon, authenticated;
grant execute on function public.fn_nps_interpretar_resposta(text) to service_role;

-- ── A captura ───────────────────────────────────────────────────────────────
create or replace function public.fn_nps_captura_resposta()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.nps_pesquisas;
  c public.conversations;
  cfg public.nps_configuracoes;
  r jsonb;
  v_nota integer;
  v_resto text;
  v_novo text;
  v_papel text;
begin
  if new.direction <> 'inbound' or new.type in ('reaction', 'system') then
    return new;
  end if;
  -- Reentrega duplicada: o INSERT vai cair em 23505. Sem esta saída, o "2"
  -- reentregue seria lido como o motivo da nota que acabou de ser gravada.
  if new.external_id is not null and exists (
       select 1 from public.messages m
        where m.organization_id = new.organization_id and m.external_id = new.external_id) then
    return new;
  end if;

  select * into p
    from public.nps_pesquisas
   where organization_id = new.organization_id
     and conversation_id = new.conversation_id
     and estado in ('aguardando_nota', 'aguardando_motivo')
   order by enviada_em desc nulls last
   limit 1
   for update;
  if not found then
    return new;
  end if;
  -- Mensagem claramente anterior à pergunta (entrega atrasada) não a responde.
  -- A folga cobre relógio de aparelho adiantado em relação ao servidor.
  if p.enviada_em is not null and new.sent_at < p.enviada_em - interval '2 minutes' then
    return new;
  end if;

  select * into c from public.conversations
   where id = new.conversation_id and organization_id = new.organization_id;
  if not found or c.status not in ('closed', 'resolved') or c.service_revision <> p.service_revision then
    update public.nps_pesquisas set estado = 'expirada', expirada_por = 'revisao_mudou' where id = p.id;
    return new;
  end if;
  if p.prazo_ate is not null and now() > p.prazo_ate then
    update public.nps_pesquisas set estado = 'expirada', expirada_por = 'prazo' where id = p.id;
    return new;
  end if;
  if new.type <> 'text' or new.body is null then
    update public.nps_pesquisas set estado = 'expirada', expirada_por = 'outra_mensagem' where id = p.id;
    return new;
  end if;

  select * into cfg from public.nps_configuracoes where organization_id = new.organization_id;

  if p.estado = 'aguardando_nota' then
    r := public.fn_nps_interpretar_resposta(new.body);
    if r is null then
      update public.nps_pesquisas set estado = 'expirada', expirada_por = 'outra_mensagem' where id = p.id;
      return new;
    end if;
    v_nota := (r->>'nota')::integer;
    v_resto := r->>'resto';
    if coalesce(cfg.pedir_motivo, false) and v_nota < coalesce(cfg.motivo_abaixo_de, 7) and v_resto = '' then
      v_novo := 'aguardando_motivo';
    else
      v_novo := 'respondida';
    end if;
    update public.nps_pesquisas
       set nota = v_nota,
           nota_em = now(),
           motivo = nullif(left(v_resto, 4000), ''),
           estado = v_novo,
           respondida_em = case when v_novo = 'respondida' then now() else null end
     where id = p.id;
    v_papel := 'nota';
  else
    -- aguardando_motivo: uma pergunta ("?") não é motivo — é atendimento.
    if position('?' in new.body) > 0 then
      update public.nps_pesquisas set estado = 'expirada', expirada_por = 'outra_mensagem' where id = p.id;
      return new;
    end if;
    update public.nps_pesquisas
       set motivo = left(btrim(new.body), 4000),
           estado = 'respondida',
           respondida_em = now()
     where id = p.id;
    v_novo := 'respondida';
    v_papel := 'motivo';
  end if;

  -- `service_revision` preenchido: fn_service_inbound sai cedo e a conversa
  -- continua fechada. `metadata.nps`: quem decide "esta mensagem acorda alguém?"
  -- (fn_emit_message_event, pós-entrada em TypeScript) a reconhece.
  new.service_revision := c.service_revision;
  new.metadata := coalesce(new.metadata, '{}'::jsonb)
    || jsonb_build_object('nps', jsonb_build_object('pesquisa_id', p.id, 'papel', v_papel));

  perform public.fn_log_event(
    new.organization_id,
    'nps.resposta_registrada',
    jsonb_build_object(
      'nps_id', p.id,
      'conversation_id', p.conversation_id,
      'contact_id', p.contact_id,
      'etapa', v_papel,
      'estado', v_novo
    )
  );
  return new;
end;
$$;
revoke execute on function public.fn_nps_captura_resposta() from public, anon, authenticated;
grant execute on function public.fn_nps_captura_resposta() to service_role;

-- Nome começa com `trg_n`: depois de `trg_message_service_lock` (que serializa
-- por contato) e antes dos gatilhos AFTER, que já enxergam a linha marcada.
drop trigger if exists trg_nps_captura_resposta on public.messages;
create trigger trg_nps_captura_resposta
  before insert on public.messages
  for each row
  when (new.direction = 'inbound')
  execute function public.fn_nps_captura_resposta();

-- ── A resposta do NPS não é "mensagem recebida" ─────────────────────────────
-- Corpo vigente de fn_emit_message_event (0719/Otis) com UMA saída a mais.
create or replace function public.fn_emit_message_event() returns trigger
language plpgsql set search_path to 'public', 'pg_temp' as $$
declare
  v_event text;
  v_otis uuid;
begin
  -- A conversa com o Otis não emite message.*: nenhum push, webhook, automação ou
  -- IA de atendimento a vê, e o texto não vai para o event_log. O único evento é
  -- a pergunta, que o assistente consome.
  select c.otis_user_id into v_otis from public.conversations c
   where c.id = new.conversation_id and c.organization_id = new.organization_id;
  if v_otis is not null then
    if new.direction = 'outbound' and new.sent_by_user_id = v_otis then
      perform public.fn_log_event(new.organization_id, 'otis.mensagem_enviada',
        jsonb_build_object('message_id', new.id, 'conversation_id', new.conversation_id));
    end if;
    return new;
  end if;

  -- A nota (ou o motivo) que o cliente deu à pesquisa de NPS já foi tratada por
  -- trg_nps_captura_resposta: IA, automação, push e webhook não a veem como
  -- mensagem nova, senão a resposta "9" acordaria o atendimento que acabou.
  if new.direction = 'inbound' and new.metadata ? 'nps' then
    return new;
  end if;

  if new.direction = 'inbound' then
    if exists (select 1 from public.conversations c
               where c.id = new.conversation_id and c.organization_id = new.organization_id and c.is_group) then
      v_event := 'message.group_received';
    else
      v_event := 'message.received';
    end if;
  else
    v_event := case new.status
                 when 'sending' then 'message.sending'
                 when 'sent' then 'message.sent'
                 when 'failed' then 'message.failed'
                 else 'message.outbound'
               end;
  end if;

  perform public.fn_log_event(
    new.organization_id, v_event,
    jsonb_build_object(
      'message_id', new.id, 'conversation_id', new.conversation_id,
      'contact_id', new.contact_id, 'direction', new.direction,
      'type', new.type, 'status', new.status, 'external_id', new.external_id,
      'channel_session_id', new.channel_session_id,
      'body_preview', "left"(new.body, 280)
    )
  );
  return new;
end$$;

-- ── A nota do NPS não conta como mensagem a responder ───────────────────────
-- Corpo vigente de fn_mark_conversation_message com UMA guarda a mais. Ela é
-- chamada do TypeScript depois do INSERT, nos três canais.
create or replace function public.fn_mark_conversation_message(p_conv uuid, p_direction text, p_preview text, p_at timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
declare c public.conversations; pre_contact uuid;
begin
 select * into c from public.conversations where id=p_conv;
 if not found then return; end if;
 pre_contact:=c.contact_id;
 perform public.fn_service_lock(c.organization_id,c.contact_id);
 select * into c from public.conversations where id=p_conv for no key update;
 if c.contact_id is distinct from pre_contact then raise exception 'service_contact_changed' using errcode='40001'; end if;
 if p_direction='inbound' and p_at<=c.service_closed_at then return; end if;
 -- NPS (0760): a nota que o cliente deu à pesquisa NÃO é atendimento novo. O
 -- gatilho de captura marcou a mensagem (metadata.nps); aqui ela só abre a
 -- janela de 24h (`last_inbound_at`) e não mexe em não lidas, espera da Fila
 -- nem prévia — a conversa segue fechada e ninguém tem o que responder.
 if p_direction='inbound' and exists (
      select 1 from public.messages m
       where m.conversation_id=p_conv and m.organization_id=c.organization_id
         and m.direction='inbound' and m.metadata ? 'nps'
         and m.sent_at between p_at - interval '1 second' and p_at + interval '1 second') then
   update public.conversations set last_inbound_at=greatest(last_inbound_at,p_at)
    where id=p_conv and organization_id=c.organization_id;
   return;
 end if;
 update public.conversations set
  last_message_at=greatest(last_message_at,p_at),
  last_message_preview=case when last_message_at is null or p_at>=last_message_at then p_preview else last_message_preview end,
  last_inbound_at=case when p_direction='inbound' then greatest(last_inbound_at,p_at) else last_inbound_at end,
  last_outbound_at=case when p_direction='outbound' then greatest(last_outbound_at,p_at) else last_outbound_at end,
  unread_count_for_assignee=case when p_direction='inbound' then unread_count_for_assignee+1 when p_direction='outbound' then 0 else unread_count_for_assignee end,
  -- A régua da Fila (issue #990). Inbound, na ordem: (1) mensagem ATRASADA
  -- (escrita antes da última resposta) já está respondida e não é espera —
  -- mantém o que havia; (2) a espera guardada é de uma mensagem SEM RESPOSTA
  -- deste atendimento — o cliente insistiu, e fica o começo da espera, o mais
  -- ANTIGO dos dois; (3) não havia espera (tudo respondido) ou ela é de um
  -- atendimento já encerrado — a espera de agora começa nesta mensagem. No
  -- outbound: resposta anterior à espera guardada não a responde (fora de
  -- ordem, mantém); qualquer outra responde tudo até aqui e a coluna volta ao
  -- last_inbound_at — "não há mensagem sem resposta".
  awaiting_since=case
    when p_direction='inbound' then
      case
        when p_at<=coalesce(c.last_outbound_at,'-infinity'::timestamptz) then
          coalesce(c.awaiting_since,greatest(coalesce(c.last_inbound_at,'-infinity'::timestamptz),p_at))
        when c.awaiting_since>coalesce(c.last_outbound_at,'-infinity'::timestamptz)
         and c.awaiting_since>coalesce(c.service_closed_at,'-infinity'::timestamptz) then
          least(c.awaiting_since,p_at)
        else p_at
      end
    else
      case
        when c.awaiting_since is not null and p_at<c.awaiting_since then c.awaiting_since
        else c.last_inbound_at
      end
  end
 where id=p_conv and organization_id=c.organization_id;
 update public.contacts set last_activity_at=greatest(last_activity_at,p_at)
 where id=c.contact_id and organization_id=c.organization_id;
end; $$;
revoke execute on function public.fn_mark_conversation_message(uuid, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.fn_mark_conversation_message(uuid, text, text, timestamptz) to service_role;

-- ── Expirar o que venceu ────────────────────────────────────────────────────
-- Pesquisa aguardando que passou do prazo, ou cuja conversa já não está fechada
-- NA MESMA revisão (reabriu por outro caminho). Devolve o que expirou para o
-- cron enviar a mensagem de encerramento (só por prazo) e abrir o aviso de
-- detrator. "enviando" há mais de 15 min é envio que morreu no meio: falhou, e
-- NUNCA é reenviado.
create or replace function public.fn_nps_expirar()
returns table (
  id uuid, organization_id uuid, conversation_id uuid, contact_id uuid,
  channel_session_id uuid, service_revision bigint, expirada_por text, nota smallint,
  abaixo_do_limiar boolean, avisar boolean, texto_expiracao text
)
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.nps_pesquisas q set estado = 'falhou'
   where q.estado = 'enviando' and q.created_at < now() - interval '15 minutes';

  return query
  with alvo as (
    select p.id as pid,
           case when c.id is null or c.status not in ('closed', 'resolved')
                     or c.service_revision <> p.service_revision
                then 'revisao_mudou' else 'prazo' end as motivo
      from public.nps_pesquisas p
      left join public.conversations c
        on c.id = p.conversation_id and c.organization_id = p.organization_id
     where p.estado in ('aguardando_nota', 'aguardando_motivo')
       and (p.prazo_ate < now() or c.id is null or c.status not in ('closed', 'resolved')
            or c.service_revision <> p.service_revision)
       for update of p skip locked
  ), up as (
    update public.nps_pesquisas p
       set estado = 'expirada', expirada_por = a.motivo
      from alvo a where p.id = a.pid
    returning p.*
  )
  select up.id, up.organization_id, up.conversation_id, up.contact_id, up.channel_session_id,
         up.service_revision, up.expirada_por, up.nota,
         (up.nota is not null and up.nota < coalesce(cfg.motivo_abaixo_de, 7)
            and up.aviso_detrator_em is null),
         (up.expirada_por = 'prazo' and coalesce(cfg.avisar_ao_expirar, false)
            and up.aviso_expiracao_enviado_em is null),
         cfg.texto_expiracao
    from up
    left join public.nps_configuracoes cfg on cfg.organization_id = up.organization_id;
end;
$$;
revoke execute on function public.fn_nps_expirar() from public, anon, authenticated;
grant execute on function public.fn_nps_expirar() to service_role;

-- ── Quem recebe a pesquisa agora ────────────────────────────────────────────
-- Conversa encerrada há `atraso_minutos`, ainda dentro da janela de
-- `expira_em_horas`, em que o cliente escreveu, que alguém atendeu (pessoa ou
-- IA, conforme o público), sem pesquisa para ESTE atendimento e sem resposta
-- recente do mesmo contato. Só a RESPOSTA consome o intervalo: pesquisa enviada
-- e ignorada volta a ser feita no próximo fechamento.
create or replace function public.fn_nps_candidatas(p_limite integer default 50)
returns table (
  organization_id uuid,
  conversation_id uuid,
  contact_id uuid,
  service_revision bigint,
  channel_session_id uuid,
  tipo_atendimento text,
  atendente_user_id uuid,
  ai_agent_id uuid,
  texto_pergunta text,
  expira_em_horas integer
)
language sql
stable
security definer
set search_path = public
as $$
  select c.organization_id, c.id, c.contact_id, c.service_revision, c.channel_session_id,
         case when t.humanas > 0 then 'humano' else 'ia' end,
         coalesce(t.atendente, c.assigned_to_user_id),
         c.active_ai_agent_id,
         cfg.texto_pergunta, cfg.expira_em_horas
    from public.nps_configuracoes cfg
    join public.conversations c on c.organization_id = cfg.organization_id
    join public.contacts k on k.id = c.contact_id and k.organization_id = c.organization_id
   cross join lateral (
     select
       (select count(*) from public.messages m
         where m.organization_id = c.organization_id and m.conversation_id = c.id
           and m.direction = 'outbound'
           and m.sent_at >= c.service_started_at and m.sent_at <= c.service_closed_at
           and (m.sent_via in ('user', 'external_device')
                or (m.sent_via = 'crm' and m.sent_by_user_id is not null))) as humanas,
       (select count(*) from public.messages m
         where m.organization_id = c.organization_id and m.conversation_id = c.id
           and m.direction = 'outbound'
           and m.sent_at >= c.service_started_at and m.sent_at <= c.service_closed_at
           and m.sent_via = 'ai') as ias,
       (select m.sent_by_user_id from public.messages m
         where m.organization_id = c.organization_id and m.conversation_id = c.id
           and m.direction = 'outbound' and m.sent_by_user_id is not null
           and m.sent_at >= c.service_started_at and m.sent_at <= c.service_closed_at
           and (m.sent_via in ('user', 'external_device') or m.sent_via = 'crm')
         order by m.sent_at desc limit 1) as atendente
   ) t
   where cfg.habilitada
     and public.fn_org_operante(cfg.organization_id)
     and c.status in ('closed', 'resolved')
     and c.service_closed_at is not null
     and c.service_started_at is not null
     and c.service_closed_at <= now() - make_interval(mins => cfg.atraso_minutos)
     and c.service_closed_at >= coalesce(cfg.habilitada_em, '-infinity'::timestamptz)
     and now() < c.service_closed_at + make_interval(hours => cfg.expira_em_horas)
     and not c.is_group
     and c.otis_user_id is null
     and c.channel = 'whatsapp'
     and c.last_inbound_at is not null
     and c.last_inbound_at >= c.service_started_at
     and not k.is_blocked and not k.is_anonymized and k.is_merged_into is null
     and not k.is_personal
     and k.phone_number is not null
     and coalesce(k.consent->'marketing'->>'declined_at', '') = ''
     and (case cfg.publico
            when 'todos' then (t.humanas + t.ias) > 0
            when 'humano' then t.humanas > 0
            else t.humanas = 0 and t.ias > 0
          end)
     and not exists (
       select 1 from public.nps_pesquisas p
        where p.organization_id = c.organization_id
          and p.conversation_id = c.id and p.service_revision = c.service_revision)
     and not exists (
       select 1 from public.nps_pesquisas p
        where p.organization_id = c.organization_id and p.contact_id = c.contact_id
          and ((p.estado = 'respondida'
                and p.respondida_em > now() - make_interval(days => cfg.intervalo_dias_por_contato))
               or p.estado in ('enviando', 'aguardando_nota', 'aguardando_motivo')))
   order by c.service_closed_at
   limit greatest(p_limite, 1);
$$;
revoke execute on function public.fn_nps_candidatas(integer) from public, anon, authenticated;
grant execute on function public.fn_nps_candidatas(integer) to service_role;

-- ── O resultado, para a tela de Análise ─────────────────────────────────────
-- NPS = %promotores (9–10) − %detratores (0–6), sobre as pesquisas COM nota.
create or replace function public.fn_nps_resumo(
  p_org uuid, p_from timestamptz, p_to timestamptz, p_tz text default 'America/Sao_Paulo'
) returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with base as (
    select * from public.nps_pesquisas
     where organization_id = p_org
       and enviada_em >= p_from and enviada_em < p_to
       and estado not in ('enviando', 'falhou')
  ), resp as (
    select * from base where nota is not null
  ), tot as (
    select count(*) as n,
           count(*) filter (where nota >= 9) as prom,
           count(*) filter (where nota between 7 and 8) as neut,
           count(*) filter (where nota <= 6) as detr,
           round(avg(nota)::numeric, 1) as media
      from resp
  )
  select jsonb_build_object(
    'enviadas', (select count(*) from base),
    'respondidas', (select n from tot),
    'promotores', (select prom from tot),
    'neutros', (select neut from tot),
    'detratores', (select detr from tot),
    'media', (select media from tot),
    'nps', (select case when n = 0 then null else round(100.0 * (prom - detr) / n) end from tot),
    'serie', coalesce((
      select jsonb_agg(jsonb_build_object(
               'dia', d.dia, 'respondidas', d.n,
               'nps', case when d.n = 0 then null else round(100.0 * (d.prom - d.detr) / d.n) end)
             order by d.dia)
        from (select (nota_em at time zone p_tz)::date as dia, count(*) as n,
                     count(*) filter (where nota >= 9) as prom,
                     count(*) filter (where nota <= 6) as detr
                from resp group by 1) d), '[]'::jsonb),
    'por_atendente', coalesce((
      select jsonb_agg(jsonb_build_object(
               'user_id', a.atendente_user_id, 'respondidas', a.n, 'media', a.media,
               'nps', case when a.n = 0 then null else round(100.0 * (a.prom - a.detr) / a.n) end)
             order by a.n desc)
        from (select atendente_user_id, count(*) as n, round(avg(nota)::numeric, 1) as media,
                     count(*) filter (where nota >= 9) as prom,
                     count(*) filter (where nota <= 6) as detr
                from resp where tipo_atendimento = 'humano' group by 1) a), '[]'::jsonb),
    'por_agente_ia', coalesce((
      select jsonb_agg(jsonb_build_object(
               'ai_agent_id', g.ai_agent_id, 'respondidas', g.n, 'media', g.media,
               'nps', case when g.n = 0 then null else round(100.0 * (g.prom - g.detr) / g.n) end)
             order by g.n desc)
        from (select ai_agent_id, count(*) as n, round(avg(nota)::numeric, 1) as media,
                     count(*) filter (where nota >= 9) as prom,
                     count(*) filter (where nota <= 6) as detr
                from resp where tipo_atendimento = 'ia' group by 1) g), '[]'::jsonb),
    'ultimas', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', u.id, 'conversation_id', u.conversation_id, 'nota', u.nota, 'motivo', u.motivo,
               'respondida_em', u.nota_em, 'tipo_atendimento', u.tipo_atendimento,
               'atendente_user_id', u.atendente_user_id, 'ai_agent_id', u.ai_agent_id)
             order by u.nota_em desc)
        from (select * from resp order by nota_em desc limit 20) u), '[]'::jsonb)
  );
$$;
revoke execute on function public.fn_nps_resumo(uuid, timestamptz, timestamptz, text) from public, anon, authenticated;
grant execute on function public.fn_nps_resumo(uuid, timestamptz, timestamptz, text) to service_role;

-- ── Aviso de detrator na Central ────────────────────────────────────────────
-- Quem escreve o motivo não reabre a conversa; sem este aviso ninguém da equipe
-- leria a reclamação. O vocabulário completo do CHECK é o vigente (0728+Otis).
alter table public.agent_inbox_items drop constraint if exists agent_inbox_items_kind_check;
alter table public.agent_inbox_items add constraint agent_inbox_items_kind_check check (kind in (
  'appointment_outcome_required',
  'appointment_recovery_review',
  'qr_rescan',
  'routing_unassigned',
  'job_dead',
  'event_dead',
  'budget_exceeded',
  'handoff',
  'promotion_review',
  'judge_unaligned',
  'followup_dead',
  'snooze_expired',
  'next_action_ambiguous',
  'risk_backlog_seeded',
  'reactivation_expired',
  'capabilities_missing',
  'message_send_stuck',
  'midia_nao_lida',
  'channel_template_review',
  'channel_number_alert',
  'promise_unfulfilled',
  'contact_proposal_expired',
  'budget_warning',
  'conhecimento_nao_indexado',
  'voice_call_missed',
  'case_stale',
  'aviso_de_caso_nao_entregue',
  'followup_sem_agente',
  'canal_mudo_sem_numero',
  'proposal_expired_notice',
  'proposal_acceptance_rate_drop',
  'proposal_promised_not_created',
  'proposta_travada',
  'proposta_pronta_para_revisao',
  'org_reativada',
  'jev_pedido_de_humano',
  'jev_parar_de_receber',
  'canal_pausado',
  'cobranca',
  'email_de_login_trocado',
  'otis_coins_baixo',
  'otis_coins_zerado',
  'otis_coins_retomado',
  'otis_anti_loop',
  'otis_custo_anormal',
  'nps_detrator',
  'other'
));

-- ── LGPD: o motivo é texto do cliente ───────────────────────────────────────
-- A nota fica (não identifica ninguém); o texto sai quando o contato é
-- anonimizado, no mesmo desenho dos demais `fn_redigir_*`.
create or replace function public.fn_redigir_nps_do_contato_anonimizado()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.nps_pesquisas
     set motivo = '(anonimizado)'
   where organization_id = new.organization_id
     and contact_id = new.id
     and motivo is not null
     and motivo <> '(anonimizado)';
  return new;
end;
$$;
revoke execute on function public.fn_redigir_nps_do_contato_anonimizado() from public, anon, authenticated;
grant execute on function public.fn_redigir_nps_do_contato_anonimizado() to service_role;

drop trigger if exists trg_redigir_nps_ao_anonimizar on public.contacts;
create trigger trg_redigir_nps_ao_anonimizar
  after update of is_anonymized on public.contacts
  for each row
  when (new.is_anonymized is true and old.is_anonymized is distinct from true)
  execute function public.fn_redigir_nps_do_contato_anonimizado();

notify pgrst, 'reload schema';
