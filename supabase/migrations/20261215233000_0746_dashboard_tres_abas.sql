-- manifest: **Dashboard em três abas (Visão geral, IA e Atendimento).** Cria `atendimento_episodios`, uma linha por atendimento de uma conversa, gravada só por gatilhos: `conversations` guarda apenas o ÚLTIMO encerramento e a ÚLTIMA transferência, e a entrada na fila humana não era gravada em lugar nenhum. Guarda instantes (início, primeira mensagem do cliente, primeira resposta da IA, transferência, entrada na fila, primeira resposta humana, encerramento), o agente e o responsável — nenhum texto nem dado do contato. O histórico começa aqui: só as conversas abertas são carregadas (`parcial`), para a fila de agora nascer certa, e período anterior à primeira gravação não é estimado. Falha no gatilho vira aviso e nunca impede mensagem ou conversa de gravar. As leituras (`fn_dashboard_*`) são SECURITY INVOKER: a RLS de `crm_leads` e `conversations` é o portão; as duas que leem `llm_calls` (fechada para `authenticated`) só o servidor executa, depois de exigir gestor e com a organização da sessão. Moeda não mistura; ausência é `null`; `moved_to_another_pipeline` não é perda. `fn_dashboard_vendas` (0719) fica como está, porque o Otis a chama. Idempotente, portável em psql puro, com apêndice no baseline.

create table if not exists public.atendimento_episodios (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  iniciado_em timestamptz not null,
  -- Sem mensagem do cliente não há quem esperar: contato iniciado pela equipe não entra na fila.
  cliente_escreveu_em timestamptz,
  primeira_ia_em timestamptz,
  ai_agent_id uuid references public.ai_agents(id) on delete set null,
  transferida_em timestamptz,
  entrou_na_fila_em timestamptz,
  primeira_resposta_humana_em timestamptz,
  -- A espera ATUAL: recomeça quando a conversa é transferida de novo ou solta de volta na fila.
  na_fila_desde timestamptz,
  respondida_em timestamptz,
  responsavel_user_id uuid references auth.users(id) on delete set null,
  encerrada_em timestamptz,
  -- Conversa que já estava aberta quando o registro começou: o início é aproximado.
  parcial boolean not null default false,
  registrado_em timestamptz not null default now()
);

create unique index if not exists atendimento_episodios_um_aberto
  on public.atendimento_episodios (conversation_id) where encerrada_em is null;
create index if not exists atendimento_episodios_abertos
  on public.atendimento_episodios (organization_id) where encerrada_em is null;
create index if not exists atendimento_episodios_encerrados
  on public.atendimento_episodios (organization_id, encerrada_em) where encerrada_em is not null;
create index if not exists atendimento_episodios_registro
  on public.atendimento_episodios (organization_id, registrado_em);
create index if not exists atendimento_episodios_conversa
  on public.atendimento_episodios (conversation_id, iniciado_em);

alter table public.atendimento_episodios enable row level security;

-- Vê o episódio quem vê a conversa: a subconsulta passa pela RLS de `conversations`.
drop policy if exists atendimento_episodios_select on public.atendimento_episodios;
create policy atendimento_episodios_select on public.atendimento_episodios
  for select using (
    organization_id in (select public.fn_user_org_ids())
    and exists (select 1 from public.conversations c where c.id = atendimento_episodios.conversation_id)
  );

revoke all on table public.atendimento_episodios from public, anon, authenticated;
grant select on table public.atendimento_episodios to authenticated;
grant all on table public.atendimento_episodios to service_role;

-- Os três gatilhos. Todos com `exception when others`: métrica não derruba atendimento.

create or replace function public.fn_episodio_da_conversa()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  ep record; -- `record`, e não o tipo da tabela: erro de tipo escaparia do `exception` abaixo.
  v_agora timestamptz := clock_timestamp();
  v_humano boolean;
  v_inicio timestamptz;
begin
  if new.is_group or new.otis_user_id is not null then return null; end if;
  begin
    if new.status in ('closed', 'resolved', 'archived') then
      update public.atendimento_episodios
         set encerrada_em = coalesce(new.service_closed_at, v_agora),
             responsavel_user_id = coalesce(new.assigned_to_user_id, responsavel_user_id)
       where conversation_id = new.id and encerrada_em is null;
      return null;
    end if;

    select * into ep from public.atendimento_episodios
     where conversation_id = new.id and encerrada_em is null;
    if not found then
      v_inicio := coalesce(new.service_started_at, new.created_at, v_agora);
      insert into public.atendimento_episodios
        (organization_id, conversation_id, iniciado_em, cliente_escreveu_em, responsavel_user_id)
      values (new.organization_id, new.id, v_inicio,
        case when new.last_inbound_at >= v_inicio then new.last_inbound_at end, new.assigned_to_user_id)
      on conflict (conversation_id) where encerrada_em is null do nothing;
      select * into ep from public.atendimento_episodios
       where conversation_id = new.id and encerrada_em is null;
      if not found then return null; end if;
    end if;

    -- A mensagem do canal chega com a hora do aparelho, alguns segundos antes de a conversa nascer.
    if ep.cliente_escreveu_em is null and tg_op = 'UPDATE'
       and new.last_inbound_at is distinct from old.last_inbound_at
       and new.last_inbound_at >= ep.iniciado_em - interval '10 minutes' then
      ep.cliente_escreveu_em := new.last_inbound_at;
      ep.iniciado_em := least(ep.iniciado_em, new.last_inbound_at);
    end if;

    -- Responsável escolhido pelo rodízio não é atendimento humano: a IA continua falando.
    v_humano := coalesce(new.bot_silenced_until > v_agora, false) or new.contato_trava_humano;
    if v_humano and ep.cliente_escreveu_em is not null then
      if ep.entrou_na_fila_em is null then
        ep.entrou_na_fila_em := case when ep.primeira_ia_em is null then ep.cliente_escreveu_em else v_agora end;
        ep.na_fila_desde := ep.entrou_na_fila_em;
      elsif tg_op = 'UPDATE' and old.assigned_to_user_id is not null and new.assigned_to_user_id is null then
        ep.na_fila_desde := v_agora;
        ep.respondida_em := null;
      end if;
    end if;

    update public.atendimento_episodios
       set iniciado_em = ep.iniciado_em, cliente_escreveu_em = ep.cliente_escreveu_em,
           entrou_na_fila_em = ep.entrou_na_fila_em, na_fila_desde = ep.na_fila_desde,
           respondida_em = ep.respondida_em, responsavel_user_id = new.assigned_to_user_id
     where id = ep.id
       and (iniciado_em, cliente_escreveu_em, entrou_na_fila_em, na_fila_desde, respondida_em, responsavel_user_id)
           is distinct from
           (ep.iniciado_em, ep.cliente_escreveu_em, ep.entrou_na_fila_em, ep.na_fila_desde, ep.respondida_em, new.assigned_to_user_id);
  exception when others then
    raise warning 'fn_episodio_da_conversa: %', sqlerrm;
  end;
  return null;
end;
$$;

create or replace function public.fn_episodio_da_mensagem()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_agente uuid;
begin
  if tg_op = 'UPDATE' then
    if old.status in ('sent', 'delivered', 'read') then return null; end if;
  end if;
  begin
    if new.sent_via = 'ai' then
      if not exists (select 1 from public.atendimento_episodios e
                      where e.conversation_id = new.conversation_id and e.encerrada_em is null
                        and (e.primeira_ia_em is null or e.ai_agent_id is null)) then
        return null;
      end if;
      -- Só conversa roteada guarda o agente; nas outras, quem falou é quem acabou de ser chamado.
      select c.active_ai_agent_id into v_agente from public.conversations c where c.id = new.conversation_id;
      if v_agente is null then
        select l.agent_id into v_agente from public.llm_calls l
         where l.organization_id = new.organization_id and l.contact_id = new.contact_id
           and l.agent_id is not null and l.created_at > now() - interval '15 minutes'
         order by l.created_at desc limit 1;
      end if;
      update public.atendimento_episodios
         set primeira_ia_em = coalesce(primeira_ia_em, new.sent_at),
             ai_agent_id = coalesce(ai_agent_id, v_agente)
       where conversation_id = new.conversation_id and encerrada_em is null
         and new.sent_at >= iniciado_em - interval '10 minutes';
    elsif new.sent_via in ('user', 'external_device')
       or (new.sent_via = 'crm' and new.sent_by_user_id is not null) then
      update public.atendimento_episodios
         set entrou_na_fila_em = coalesce(entrou_na_fila_em,
               case when primeira_ia_em is null then cliente_escreveu_em else new.sent_at end),
             na_fila_desde = coalesce(na_fila_desde,
               case when primeira_ia_em is null then cliente_escreveu_em else new.sent_at end),
             primeira_resposta_humana_em = coalesce(primeira_resposta_humana_em, new.sent_at),
             respondida_em = new.sent_at
       where conversation_id = new.conversation_id and encerrada_em is null
         and respondida_em is null
         and cliente_escreveu_em is not null and new.sent_at >= cliente_escreveu_em;
    end if;
  exception when others then
    raise warning 'fn_episodio_da_mensagem: %', sqlerrm;
  end;
  return null;
end;
$$;

create or replace function public.fn_episodio_da_passagem()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  begin
    update public.atendimento_episodios
       set transferida_em = coalesce(transferida_em, new.criado_em),
           entrou_na_fila_em = coalesce(entrou_na_fila_em, new.criado_em),
           -- Transferida de novo depois de atendida: a espera recomeça.
           na_fila_desde = case when respondida_em is not null or na_fila_desde is null
                                then new.criado_em else na_fila_desde end,
           respondida_em = null
     where conversation_id = new.conversation_id and encerrada_em is null;
  exception when others then
    raise warning 'fn_episodio_da_passagem: %', sqlerrm;
  end;
  return null;
end;
$$;

revoke execute on function public.fn_episodio_da_conversa() from public, anon, authenticated;
revoke execute on function public.fn_episodio_da_mensagem() from public, anon, authenticated;
revoke execute on function public.fn_episodio_da_passagem() from public, anon, authenticated;

-- `trg_zz_`: por último entre os gatilhos da linha, com a conversa já travada por quem veio antes.
drop trigger if exists trg_zz_episodio_da_conversa on public.conversations;
create trigger trg_zz_episodio_da_conversa
  after insert or update of status, assigned_to_user_id, bot_silenced_until, contato_trava_humano,
    last_inbound_at, service_started_at
  on public.conversations for each row execute function public.fn_episodio_da_conversa();

drop trigger if exists trg_zz_episodio_da_mensagem on public.messages;
create trigger trg_zz_episodio_da_mensagem
  after insert or update of status on public.messages for each row
  when (new.direction = 'outbound' and new.status in ('sent', 'delivered', 'read') and new.otis_user_id is null)
  execute function public.fn_episodio_da_mensagem();

drop trigger if exists trg_zz_episodio_da_passagem on public.passagens_de_atendimento;
create trigger trg_zz_episodio_da_passagem
  after insert on public.passagens_de_atendimento
  for each row execute function public.fn_episodio_da_passagem();

-- As conversas abertas hoje. Reaplicar só completa a que ainda não tem episódio.
insert into public.atendimento_episodios
  (organization_id, conversation_id, iniciado_em, cliente_escreveu_em, primeira_ia_em, ai_agent_id,
   entrou_na_fila_em, na_fila_desde, primeira_resposta_humana_em, respondida_em, responsavel_user_id, parcial)
select f.organization_id, f.id, f.inicio, f.cliente, f.ia, f.active_ai_agent_id,
       f.fila, f.fila, h.em, h.em, f.assigned_to_user_id, true
  from (
    select b.*, case when b.humano and b.cliente is not null
                     then greatest(b.inicio, coalesce(b.last_handoff_at, b.awaiting_since, b.cliente)) end as fila
      from (
        select c.id, c.organization_id, c.active_ai_agent_id, c.assigned_to_user_id, c.last_handoff_at,
               c.awaiting_since,
               coalesce(c.service_started_at, c.created_at) as inicio,
               case when c.last_inbound_at >= coalesce(c.service_started_at, c.created_at) - interval '10 minutes'
                    then c.last_inbound_at end as cliente,
               (coalesce(c.bot_silenced_until > now(), false) or c.contato_trava_humano) as humano,
               (select min(m.sent_at) from public.messages m
                 where m.conversation_id = c.id and m.sent_at >= coalesce(c.service_started_at, c.created_at)
                   and m.direction = 'outbound' and m.sent_via = 'ai'
                   and m.status in ('sent', 'delivered', 'read')) as ia
          from public.conversations c
         where c.status not in ('closed', 'resolved', 'archived')
           and not c.is_group and c.otis_user_id is null
           and not exists (select 1 from public.atendimento_episodios e where e.conversation_id = c.id)
      ) b
  ) f
  left join lateral (
    select min(m.sent_at) as em from public.messages m
     where m.conversation_id = f.id and m.sent_at >= f.fila and m.direction = 'outbound'
       and m.sent_via in ('user', 'external_device') and m.status in ('sent', 'delivered', 'read')
  ) h on true
on conflict (conversation_id) where encerrada_em is null do nothing;

-- Leituras.

create or replace function public.fn_dashboard_fuso(p_org uuid)
returns text language sql stable set search_path = public as $$
  select coalesce((select nullif(o.timezone, '') from public.organizations o where o.id = p_org), 'America/Sao_Paulo')
$$;

-- Os negócios do recorte. `p_source = ''` é a origem não informada.
create or replace function public.fn_dashboard_negocios(
  p_org uuid, p_pipeline uuid default null, p_owner uuid default null,
  p_sem_dono boolean default false, p_source text default null, p_moeda text default null
) returns table (
  id uuid, nome text, status text, valor bigint, moeda text, etapa text, funil text, origem text,
  owner_user_id uuid, owner_agent_id uuid, agente_nome text,
  criado_em timestamptz, fechado_em timestamptz, na_etapa_desde timestamptz, motivo text
) language sql stable set search_path = public as $$
  -- Lidos uma vez só: num join direto, a RLS destas tabelas rodaria de novo a cada negócio.
  with agentes as materialized (select x.id, x.name from public.ai_agents x where x.organization_id = p_org),
  etapas as materialized (select x.id, x.name from public.crm_stages x where x.organization_id = p_org),
  funis as materialized (select x.id, x.name, x.is_archived from public.crm_pipelines x where x.organization_id = p_org)
  select l.id, l.title, l.status,
         -- Valor em outra moeda não soma: o negócio conta, o valor não.
         (case when p_moeda is null or coalesce(nullif(btrim(l.currency), ''), p_moeda) = p_moeda
               then coalesce(l.value_cents, 0) else 0 end)::bigint,
         coalesce(nullif(btrim(l.currency), ''), p_moeda),
         s.name, p.name, coalesce(nullif(btrim(l.source), ''), ''),
         l.owner_user_id, l.owner_agent_id, a.name,
         l.created_at, l.closed_at, coalesce(l.stage_changed_at, l.created_at),
         coalesce(nullif(btrim(l.lost_reason), ''), '')
    from public.crm_leads l
    left join etapas s on s.id = l.stage_id
    left join funis p on p.id = l.pipeline_id
    left join agentes a on a.id = l.owner_agent_id
   where l.organization_id = p_org
     and ((p_pipeline is null and not coalesce(p.is_archived, false)) or l.pipeline_id = p_pipeline)
     and (p_owner is null or l.owner_user_id = p_owner)
     and (not p_sem_dono or (l.owner_user_id is null and l.owner_agent_id is null))
     and (p_source is null or coalesce(nullif(btrim(l.source), ''), '') = p_source)
     and not (l.status = 'lost' and coalesce(l.lost_reason, '') = 'moved_to_another_pipeline')
$$;

create or replace function public.fn_dashboard_visao_geral(
  p_org uuid, p_from timestamptz, p_to timestamptz, p_prev_from timestamptz, p_prev_to timestamptz,
  p_pipeline uuid default null, p_owner uuid default null, p_sem_dono boolean default false,
  p_source text default null, p_moeda text default null
) returns jsonb language sql stable set search_path = public as $$
  with
  fuso as (select public.fn_dashboard_fuso(p_org) as tz),
  moeda as (
    select coalesce(p_moeda, (select o.currency from public.organizations o where o.id = p_org), 'BRL') as m
  ),
  base as materialized (
    select n.* from moeda, public.fn_dashboard_negocios(p_org, p_pipeline, p_owner, p_sem_dono, p_source, moeda.m) n
  ),
  janelas (janela, de, ate) as (values ('atual', p_from, p_to), ('anterior', p_prev_from, p_prev_to)),
  resumo as (
    select j.janela, jsonb_build_object(
      'criados', count(*) filter (where b.criado_em >= j.de and b.criado_em < j.ate),
      'ganhos', count(*) filter (where b.status = 'won' and b.fechado_em >= j.de and b.fechado_em < j.ate),
      'perdidos', count(*) filter (where b.status = 'lost' and b.fechado_em >= j.de and b.fechado_em < j.ate),
      'valor_ganho', coalesce(sum(b.valor) filter (where b.status = 'won' and b.fechado_em >= j.de and b.fechado_em < j.ate), 0),
      'valor_perdido', coalesce(sum(b.valor) filter (where b.status = 'lost' and b.fechado_em >= j.de and b.fechado_em < j.ate), 0),
      'ciclo_minutos', percentile_cont(0.5) within group (order by extract(epoch from b.fechado_em - b.criado_em) / 60)
        filter (where b.status = 'won' and b.fechado_em >= j.de and b.fechado_em < j.ate)
    ) as j
    from janelas j left join base b on true group by j.janela
  ),
  serie as (
    select j.janela, to_char(b.fechado_em at time zone f.tz, 'YYYY-MM-DD') as dia,
           count(*) as quantidade, sum(b.valor) as valor
      from janelas j join base b on b.status = 'won' and b.fechado_em >= j.de and b.fechado_em < j.ate
      cross join fuso f group by 1, 2
  ),
  abertos as (select b.*, b.na_etapa_desde <= now() - interval '7 days' as parado from base b where b.status = 'open'),
  -- Todos os funis: etapas de mesmo nome somam, e a vazia só aparece com um funil escolhido.
  etapas as (
    select min(s.name) as nome, min(s.position) as posicao, lower(btrim(s.name)) as chave
      from public.crm_stages s join public.crm_pipelines p on p.id = s.pipeline_id
     where s.organization_id = p_org and not s.is_archived and not s.is_won and not s.is_lost
       and ((p_pipeline is null and not p.is_archived) or s.pipeline_id = p_pipeline)
     group by lower(btrim(s.name))
  ),
  carteira as (
    select jsonb_build_object(
      'quantidade', count(*), 'valor', coalesce(sum(valor), 0),
      'sem_dono', count(*) filter (where owner_user_id is null and owner_agent_id is null),
      'parados', count(*) filter (where parado),
      'etapas', (select coalesce(jsonb_agg(jsonb_build_object('nome', e.nome, 'quantidade',
          (select count(*) from abertos a where lower(btrim(a.etapa)) = e.chave)) order by e.posicao, e.nome), '[]'::jsonb)
        from etapas e
       where p_pipeline is not null or exists (select 1 from abertos a where lower(btrim(a.etapa)) = e.chave))
    ) as j from abertos
  ),
  origens as (
    select b.origem,
           count(*) filter (where b.criado_em >= p_from and b.criado_em < p_to) as criados,
           count(*) filter (where b.status = 'won' and b.fechado_em >= p_from and b.fechado_em < p_to) as ganhos,
           count(*) filter (where b.status in ('won', 'lost') and b.fechado_em >= p_from and b.fechado_em < p_to) as fechados,
           coalesce(sum(b.valor) filter (where b.status = 'won' and b.fechado_em >= p_from and b.fechado_em < p_to), 0) as valor
      from base b group by b.origem
  ),
  perdas as (
    select b.motivo, count(*) as quantidade from base b
     where b.status = 'lost' and b.fechado_em >= p_from and b.fechado_em < p_to group by b.motivo
  ),
  -- Da organização inteira, sem os filtros: são as opções deles e o alcance da comparação.
  geral as (
    select least(min(l.created_at), min(l.closed_at)) as desde,
           coalesce(jsonb_agg(distinct btrim(l.currency)) filter (where nullif(btrim(l.currency), '') is not null), '[]'::jsonb) as moedas,
           coalesce(jsonb_agg(distinct btrim(l.source)) filter (where nullif(btrim(l.source), '') is not null), '[]'::jsonb) as fontes
      from public.crm_leads l where l.organization_id = p_org
  )
  select jsonb_build_object(
    'fuso', (select tz from fuso),
    'moeda', (select m from moeda),
    'moedas', (select moedas from geral),
    'historico_desde', (select desde from geral),
    'opcoes_de_origem', (select fontes from geral),
    'atual', (select j from resumo where janela = 'atual'),
    'anterior', (select j from resumo where janela = 'anterior'),
    'serie', (select coalesce(jsonb_agg(to_jsonb(s) order by s.dia), '[]'::jsonb) from serie s),
    'carteira', (select j from carteira),
    'origens', (select coalesce(jsonb_agg(to_jsonb(o) order by o.valor desc, o.ganhos desc, o.criados desc, o.origem), '[]'::jsonb)
                  from origens o where o.criados > 0 or o.fechados > 0),
    'perdas', (select coalesce(jsonb_agg(to_jsonb(x) order by x.quantidade desc, x.motivo), '[]'::jsonb) from perdas x)
  )
$$;

-- A lista por trás de cada número da Visão geral. `p_chave` é a etapa, o motivo ou a origem.
create or replace function public.fn_dashboard_oportunidades(
  p_org uuid, p_tipo text, p_from timestamptz, p_to timestamptz, p_chave text default null,
  p_pipeline uuid default null, p_owner uuid default null, p_sem_dono boolean default false,
  p_source text default null, p_limite integer default 500
) returns jsonb language sql stable set search_path = public as $$
  with linhas as materialized (
    select n.* from public.fn_dashboard_negocios(p_org, p_pipeline, p_owner, p_sem_dono, p_source) n
     where case p_tipo
       when 'ganhos' then n.status = 'won' and n.fechado_em >= p_from and n.fechado_em < p_to
       when 'criados' then n.criado_em >= p_from and n.criado_em < p_to
       when 'fechados' then n.status in ('won', 'lost') and n.fechado_em >= p_from and n.fechado_em < p_to
       when 'perda' then n.status = 'lost' and n.motivo = coalesce(p_chave, '') and n.fechado_em >= p_from and n.fechado_em < p_to
       when 'origem' then n.status = 'won' and n.origem = coalesce(p_chave, '') and n.fechado_em >= p_from and n.fechado_em < p_to
       when 'etapa' then n.status = 'open' and lower(btrim(n.etapa)) = lower(btrim(p_chave))
       when 'parados' then n.status = 'open' and n.na_etapa_desde <= now() - interval '7 days'
       when 'sem_dono' then n.status = 'open' and n.owner_user_id is null and n.owner_agent_id is null
       else false end
  )
  select jsonb_build_object(
    'total', (select count(*) from linhas),
    'linhas', coalesce((select jsonb_agg(to_jsonb(x) - 'ordem' order by x.ordem, x.id) from (
      -- Carteira: o mais parado primeiro. Período: o mais recente primeiro.
      select l.*, case when p_tipo in ('etapa', 'parados', 'sem_dono')
                       then extract(epoch from l.na_etapa_desde)
                       else -extract(epoch from case when p_tipo = 'criados' then l.criado_em else l.fechado_em end) end as ordem
        from linhas l order by ordem, l.id limit greatest(1, least(p_limite, 5000))
    ) x), '[]'::jsonb))
$$;

-- Os episódios que o recorte pode usar: os abertos e os encerrados depois de `p_desde`.
create or replace function public.fn_dashboard_episodios(
  p_org uuid, p_desde timestamptz, p_agente uuid default null, p_owner uuid default null,
  p_sem_dono boolean default false, p_canal text default null, p_sem_automatico boolean default false
) returns table (
  conversation_id uuid, contact_id uuid, canal text, iniciado_em timestamptz, primeira_ia_em timestamptz,
  ai_agent_id uuid, transferida_em timestamptz, fila_em timestamptz, primeira_resposta_em timestamptz,
  responsavel_user_id uuid, encerrada_em timestamptz, parcial boolean, situacao text, espera_desde timestamptz
) language sql stable set search_path = public as $$
  select e.conversation_id, c.contact_id, c.channel, e.iniciado_em, e.primeira_ia_em, e.ai_agent_id,
         e.transferida_em, x.fila_em, e.primeira_resposta_humana_em, e.responsavel_user_id, e.encerrada_em, e.parcial,
         case
           when e.encerrada_em is not null then 'closed'
           when x.humano and e.cliente_escreveu_em is not null and e.respondida_em is null then 'waiting'
           when x.humano and e.respondida_em is not null then 'active'
           else 'ai' end,
         coalesce(e.na_fila_desde, x.fila_em)
    from public.atendimento_episodios e
    join public.conversations c on c.id = e.conversation_id and c.organization_id = p_org
    cross join lateral (select
      -- Sem agente no ar, quem escreve espera uma pessoa desde a primeira mensagem.
      coalesce(e.entrou_na_fila_em,
        case when p_sem_automatico and e.primeira_ia_em is null then e.cliente_escreveu_em end) as fila_em,
      (coalesce(c.bot_silenced_until > now(), false) or c.contato_trava_humano or p_sem_automatico) as humano
    ) x
   where e.organization_id = p_org
     and (e.encerrada_em is null or e.encerrada_em >= p_desde)
     and (p_agente is null or e.ai_agent_id = p_agente)
     and (p_owner is null or e.responsavel_user_id = p_owner)
     and (not p_sem_dono or e.responsavel_user_id is null)
     and (p_canal is null or c.channel = p_canal)
     and not exists (select 1 from public.contacts ct where ct.id = c.contact_id and ct.is_personal)
$$;

-- Créditos dos agentes que conversam. Otis, rascunho, automação e indexação têm outro `purpose`.
-- ponytail: `llm_calls` não guarda a conversa; vale a do contato naquele instante. Contato com
-- dois canais simultâneos pode cair no outro — gravar `conversation_id` na chamada resolve.
create or replace function public.fn_dashboard_creditos(
  p_org uuid, p_from timestamptz, p_to timestamptz, p_agente uuid default null, p_canal text default null
) returns table (em timestamptz, ai_agent_id uuid, conversation_id uuid, creditos numeric)
language sql stable set search_path = public as $$
  select l.created_at, l.agent_id, c.id, l.coins
    from public.llm_calls l
    left join lateral (
      select v.id, v.channel from public.conversations v
       where v.organization_id = p_org and v.contact_id = l.contact_id and v.otis_user_id is null and not v.is_group
         and v.created_at <= l.created_at
       order by (v.last_message_at >= l.created_at) desc nulls last, v.last_message_at limit 1
    ) c on true
   where l.organization_id = p_org and l.created_at >= p_from and l.created_at < p_to
     and l.purpose in ('agent_turn', 'bot_respond', 'transcricao_de_audio', 'visao_de_imagem')
     and l.agent_id is not null and l.coins > 0
     and (p_agente is null or l.agent_id = p_agente)
     and (p_canal is null or c.channel = p_canal)
$$;

-- As passagens da IA para a equipe, com o agente do episódio em que aconteceram.
create or replace function public.fn_dashboard_transferencias(
  p_org uuid, p_from timestamptz, p_to timestamptz, p_agente uuid default null, p_canal text default null
) returns table (em timestamptz, conversation_id uuid, contact_id uuid, canal text, ai_agent_id uuid, responsavel_user_id uuid)
language sql stable set search_path = public as $$
  select distinct on (p.conversation_id) p.criado_em, p.conversation_id, c.contact_id, c.channel, e.ai_agent_id,
         coalesce(e.responsavel_user_id, c.assigned_to_user_id)
    from public.passagens_de_atendimento p
    join public.conversations c on c.id = p.conversation_id and c.organization_id = p_org
    left join lateral (
      select x.ai_agent_id, x.responsavel_user_id from public.atendimento_episodios x
       where x.conversation_id = p.conversation_id and x.iniciado_em <= p.criado_em
         and (x.encerrada_em is null or x.encerrada_em >= p.criado_em)
       order by x.iniciado_em desc limit 1
    ) e on true
   where p.organization_id = p_org and p.criado_em >= p_from and p.criado_em < p_to
     and c.otis_user_id is null and not c.is_group
     and (p_agente is null or e.ai_agent_id = p_agente)
     and (p_canal is null or c.channel = p_canal)
     and not exists (select 1 from public.contacts ct where ct.id = c.contact_id and ct.is_personal)
   order by p.conversation_id, p.criado_em desc
$$;

create or replace function public.fn_dashboard_ia(
  p_org uuid, p_from timestamptz, p_to timestamptz, p_prev_from timestamptz, p_prev_to timestamptz,
  p_agente uuid default null, p_canal text default null
) returns jsonb language sql stable set search_path = public as $$
  with
  fuso as (select public.fn_dashboard_fuso(p_org) as tz),
  inicio as (select coalesce(min(registrado_em), now()) as em from public.atendimento_episodios where organization_id = p_org),
  janelas (janela, de, ate) as (values ('atual', p_from, p_to), ('anterior', p_prev_from, p_prev_to)),
  eps as materialized (select * from public.fn_dashboard_episodios(p_org, p_prev_from, p_agente, null, false, p_canal)),
  -- A conversa conta uma vez, no dia da primeira resposta da IA dentro da janela.
  conversas as materialized (
    select distinct on (j.janela, e.conversation_id) j.janela, e.conversation_id, e.primeira_ia_em as em, e.ai_agent_id
      from janelas j cross join inicio i
      join eps e on e.primeira_ia_em >= greatest(j.de, i.em) and e.primeira_ia_em < j.ate
     order by j.janela, e.conversation_id, e.primeira_ia_em
  ),
  encerradas as materialized (
    select j.janela, e.ai_agent_id,
           (e.fila_em is null and e.primeira_resposta_em is null and e.transferida_em is null) as sem_humano
      from janelas j cross join inicio i
      join eps e on e.primeira_ia_em is not null and e.encerrada_em >= greatest(j.de, i.em) and e.encerrada_em < j.ate
  ),
  transferidas as materialized (
    select j.janela, t.* from janelas j, public.fn_dashboard_transferencias(p_org, j.de, j.ate, p_agente, p_canal) t
  ),
  creditos as materialized (
    select j.janela, c.* from janelas j, public.fn_dashboard_creditos(p_org, j.de, j.ate, p_agente, p_canal) c
  ),
  resumo as (
    select j.janela, jsonb_build_object(
      'conversas', (select count(*) from conversas c where c.janela = j.janela),
      'encerradas', (select count(*) from encerradas e where e.janela = j.janela),
      'sem_humano', (select count(*) from encerradas e where e.janela = j.janela and e.sem_humano),
      'transferidas', (select count(*) from transferidas t where t.janela = j.janela),
      'creditos', (select coalesce(sum(c.creditos), 0) from creditos c where c.janela = j.janela)
    ) as j from janelas j
  ),
  serie as (
    select janela, dia, sum(conversas) as conversas, sum(creditos) as creditos from (
      select c.janela, to_char(c.em at time zone f.tz, 'YYYY-MM-DD') as dia, 1 as conversas, 0::numeric as creditos
        from conversas c, fuso f
      union all
      select c.janela, to_char(c.em at time zone f.tz, 'YYYY-MM-DD'), 0, c.creditos from creditos c, fuso f
    ) x group by janela, dia
  ),
  agentes as (
    select a.id, a.name as nome,
      (select count(*) from conversas c where c.janela = 'atual' and c.ai_agent_id = a.id) as conversas,
      (select count(*) from encerradas e where e.janela = 'atual' and e.ai_agent_id = a.id) as encerradas,
      (select count(*) from encerradas e where e.janela = 'atual' and e.ai_agent_id = a.id and e.sem_humano) as sem_humano,
      (select count(*) from transferidas t where t.janela = 'atual' and t.ai_agent_id = a.id) as transferidas,
      (select coalesce(sum(c.creditos), 0) from creditos c where c.janela = 'atual' and c.ai_agent_id = a.id) as creditos
      from public.ai_agents a
     where a.organization_id = p_org and (p_agente is null or a.id = p_agente)
       and (a.archived_at is null
            or exists (select 1 from conversas c where c.janela = 'atual' and c.ai_agent_id = a.id)
            or exists (select 1 from creditos c where c.janela = 'atual' and c.ai_agent_id = a.id))
  )
  select jsonb_build_object(
    'fuso', (select tz from fuso),
    'historico_desde', (select em from inicio),
    'atual', (select j from resumo where janela = 'atual'),
    'anterior', (select j from resumo where janela = 'anterior'),
    'serie', (select coalesce(jsonb_agg(to_jsonb(s) order by s.dia), '[]'::jsonb) from serie s),
    'com_ia_agora', (select count(*) from eps where situacao = 'ai' and primeira_ia_em is not null),
    'agentes', (select coalesce(jsonb_agg(to_jsonb(a) order by a.creditos desc, a.conversas desc, a.nome), '[]'::jsonb) from agentes a)
  )
$$;

create or replace function public.fn_dashboard_atendimento(
  p_org uuid, p_from timestamptz, p_to timestamptz, p_prev_from timestamptz, p_prev_to timestamptz,
  p_owner uuid default null, p_sem_dono boolean default false, p_canal text default null,
  p_sem_automatico boolean default false
) returns jsonb language sql stable set search_path = public as $$
  with
  fuso as (select public.fn_dashboard_fuso(p_org) as tz),
  inicio as (select coalesce(min(registrado_em), now()) as em from public.atendimento_episodios where organization_id = p_org),
  janelas (janela, de, ate) as (values ('atual', p_from, p_to), ('anterior', p_prev_from, p_prev_to)),
  eps as materialized (
    select * from public.fn_dashboard_episodios(p_org, p_prev_from, null, p_owner, p_sem_dono, p_canal, p_sem_automatico)
  ),
  entradas as materialized (
    select j.janela, e.*,
           -- Resposta no mesmo instante da entrada é a pessoa que se antecipou: não houve espera a medir.
           case when e.primeira_resposta_em > e.fila_em
                then extract(epoch from e.primeira_resposta_em - e.fila_em) / 60 end as resposta_min
      from janelas j cross join inicio i join eps e on e.fila_em >= greatest(j.de, i.em) and e.fila_em < j.ate
  ),
  encerradas as materialized (
    select j.janela, e.*,
           case when not e.parcial then extract(epoch from e.encerrada_em - e.fila_em) / 60 end as duracao_min
      from janelas j cross join inicio i
      join eps e on e.fila_em is not null and (e.primeira_resposta_em is not null or e.transferida_em is not null)
                and e.encerrada_em >= greatest(j.de, i.em) and e.encerrada_em < j.ate
  ),
  resumo as (
    select j.janela, jsonb_build_object(
      'entradas', (select count(*) from entradas e where e.janela = j.janela),
      'respondidas', (select count(resposta_min) from entradas e where e.janela = j.janela),
      'resposta_min', (select percentile_cont(0.5) within group (order by resposta_min) from entradas e where e.janela = j.janela),
      'encerradas', (select count(*) from encerradas e where e.janela = j.janela),
      'duracao_min', (select percentile_cont(0.5) within group (order by duracao_min) from encerradas e where e.janela = j.janela)
    ) as j from janelas j
  ),
  serie as (
    select dia, sum(entradas) as entradas, sum(encerradas) as encerradas from (
      select to_char(e.fila_em at time zone f.tz, 'YYYY-MM-DD') as dia, 1 as entradas, 0 as encerradas
        from entradas e, fuso f where e.janela = 'atual'
      union all
      select to_char(e.encerrada_em at time zone f.tz, 'YYYY-MM-DD'), 0, 1 from encerradas e, fuso f where e.janela = 'atual'
    ) x group by dia
  ),
  equipe as (
    select u.user_id,
      (select count(*) from eps e where e.situacao = 'active' and e.responsavel_user_id is not distinct from u.user_id) as ativas,
      (select count(*) from encerradas e where e.janela = 'atual' and e.responsavel_user_id is not distinct from u.user_id) as encerradas,
      (select count(resposta_min) from entradas e where e.janela = 'atual' and e.responsavel_user_id is not distinct from u.user_id) as respondidas,
      (select percentile_cont(0.5) within group (order by resposta_min) from entradas e
        where e.janela = 'atual' and e.responsavel_user_id is not distinct from u.user_id) as resposta_min
      from (select distinct responsavel_user_id as user_id from eps) u
  ),
  canais as (
    select e.canal, count(*) as entradas from entradas e where e.janela = 'atual' group by e.canal
  ),
  fila as (select extract(epoch from now() - espera_desde) / 60 as minutos from eps where situacao = 'waiting')
  select jsonb_build_object(
    'fuso', (select tz from fuso),
    'historico_desde', (select em from inicio),
    'atual', (select j from resumo where janela = 'atual'),
    'anterior', (select j from resumo where janela = 'anterior'),
    'serie', (select coalesce(jsonb_agg(to_jsonb(s) order by s.dia), '[]'::jsonb) from serie s),
    'fila', (select jsonb_build_object(
      'total', count(*), 'maior_espera_min', max(minutos),
      'faixas', jsonb_build_array(
        count(*) filter (where minutos < 5), count(*) filter (where minutos >= 5 and minutos < 15),
        count(*) filter (where minutos >= 15 and minutos < 30), count(*) filter (where minutos >= 30))) from fila),
    'ativas', (select count(*) from eps where situacao = 'active'),
    'equipe', (select coalesce(jsonb_agg(to_jsonb(e)), '[]'::jsonb) from equipe e),
    'canais', (select coalesce(jsonb_agg(to_jsonb(c) order by c.entradas desc, c.canal), '[]'::jsonb) from canais c)
  )
$$;

-- A lista por trás de cada número das abas IA e Atendimento.
create or replace function public.fn_dashboard_conversas(
  p_org uuid, p_tipo text, p_from timestamptz, p_to timestamptz, p_chave text default null,
  p_agente uuid default null, p_owner uuid default null, p_sem_dono boolean default false,
  p_canal text default null, p_sem_automatico boolean default false, p_busca text default null,
  p_limite integer default 500
) returns jsonb language sql stable set search_path = public as $$
  with
  inicio as (select greatest(p_from, coalesce(min(registrado_em), now())) as de
               from public.atendimento_episodios where organization_id = p_org),
  eps as materialized (
    select e.*, i.de,
           e.primeira_ia_em is not null and e.encerrada_em >= i.de and e.encerrada_em < p_to as fim_com_ia,
           e.fila_em is null and e.primeira_resposta_em is null and e.transferida_em is null as sem_humano,
           e.fila_em is not null and (e.primeira_resposta_em is not null or e.transferida_em is not null)
             and e.encerrada_em >= i.de and e.encerrada_em < p_to as fim_humano,
           e.fila_em >= i.de and e.fila_em < p_to as entrou
      from inicio i, public.fn_dashboard_episodios(
        p_org, p_from, p_agente, p_owner, p_sem_dono, p_canal, p_sem_automatico) e
     where p_tipo <> 'transferidas'
  ),
  linhas as materialized (
    select e.conversation_id, e.contact_id, e.canal, e.iniciado_em, e.primeira_ia_em, e.ai_agent_id, e.transferida_em,
           e.fila_em, e.primeira_resposta_em, e.responsavel_user_id, e.encerrada_em, e.situacao, e.espera_desde,
           case when p_tipo in ('fila', 'faixa') then e.espera_desde
                when p_tipo = 'ia' then e.primeira_ia_em
                when p_tipo in ('entradas', 'respondidas', 'canal') then e.fila_em
                else coalesce(e.encerrada_em, e.fila_em) end as em
      from eps e
     where case p_tipo
       when 'ia' then e.primeira_ia_em >= e.de and e.primeira_ia_em < p_to
       when 'sem_humano' then e.fim_com_ia and e.sem_humano
       when 'com_humano' then e.fim_com_ia and not e.sem_humano
       when 'entradas' then e.entrou
       when 'canal' then e.entrou and e.canal = p_chave
       when 'respondidas' then e.entrou and e.primeira_resposta_em > e.fila_em
       when 'encerradas' then e.fim_humano
       when 'ativas' then e.situacao = 'active'
       when 'fila' then e.situacao = 'waiting'
       when 'faixa' then e.situacao = 'waiting' and p_chave = case
            when now() - e.espera_desde < interval '5 minutes' then '0'
            when now() - e.espera_desde < interval '15 minutes' then '1'
            when now() - e.espera_desde < interval '30 minutes' then '2' else '3' end
       when 'equipe' then e.responsavel_user_id::text is not distinct from nullif(p_chave, '')
            and (e.situacao = 'active' or e.fim_humano)
       else false end
    union all
    select t.conversation_id, t.contact_id, t.canal, null, null, t.ai_agent_id, t.em,
           null, null, t.responsavel_user_id, null, null, null, t.em
      from public.fn_dashboard_transferencias(p_org, p_from, p_to, p_agente, p_canal) t where p_tipo = 'transferidas'
  ),
  agentes as materialized (select x.id, x.name from public.ai_agents x where x.organization_id = p_org),
  achadas as materialized (
    select l.*, coalesce(nullif(btrim(ct.display_name), ''), nullif(btrim(ct.name), ''), ct.phone_number) as contato,
           a.name as agente_nome
      from linhas l
      join public.conversations c on c.id = l.conversation_id
      left join public.contacts ct on ct.id = l.contact_id
      left join agentes a on a.id = l.ai_agent_id
     where p_busca is null or strpos(lower(concat_ws(' ',
       ct.display_name, ct.name, ct.phone_number, l.conversation_id::text, l.canal, c.assigned_to_user_name)), lower(p_busca)) > 0
  )
  select jsonb_build_object(
    'total', (select count(*) from achadas),
    'linhas', coalesce((select jsonb_agg(to_jsonb(x) - 'ordem' - 'contact_id' order by x.ordem, x.conversation_id) from (
      select a.*, extract(epoch from a.em) * case when p_tipo in ('fila', 'faixa') then 1 else -1 end as ordem
        from achadas a order by ordem, a.conversation_id limit greatest(1, least(p_limite, 5000))
    ) x), '[]'::jsonb))
$$;

-- Uma a uma, e não em laço: as cercas leem o texto.
revoke all on function public.fn_dashboard_fuso(uuid) from public, anon;
grant execute on function public.fn_dashboard_fuso(uuid) to authenticated, service_role;
revoke all on function public.fn_dashboard_negocios(uuid, uuid, uuid, boolean, text, text) from public, anon;
grant execute on function public.fn_dashboard_negocios(uuid, uuid, uuid, boolean, text, text) to authenticated, service_role;
revoke all on function public.fn_dashboard_visao_geral(uuid, timestamptz, timestamptz, timestamptz, timestamptz, uuid, uuid, boolean, text, text) from public, anon;
grant execute on function public.fn_dashboard_visao_geral(uuid, timestamptz, timestamptz, timestamptz, timestamptz, uuid, uuid, boolean, text, text) to authenticated, service_role;
revoke all on function public.fn_dashboard_oportunidades(uuid, text, timestamptz, timestamptz, text, uuid, uuid, boolean, text, integer) from public, anon;
grant execute on function public.fn_dashboard_oportunidades(uuid, text, timestamptz, timestamptz, text, uuid, uuid, boolean, text, integer) to authenticated, service_role;
revoke all on function public.fn_dashboard_episodios(uuid, timestamptz, uuid, uuid, boolean, text, boolean) from public, anon;
grant execute on function public.fn_dashboard_episodios(uuid, timestamptz, uuid, uuid, boolean, text, boolean) to authenticated, service_role;
-- `authenticated` não lê `llm_calls`: estas duas só o servidor chama, depois de exigir gestor.
revoke all on function public.fn_dashboard_creditos(uuid, timestamptz, timestamptz, uuid, text) from public, anon, authenticated;
grant execute on function public.fn_dashboard_creditos(uuid, timestamptz, timestamptz, uuid, text) to service_role;
revoke all on function public.fn_dashboard_transferencias(uuid, timestamptz, timestamptz, uuid, text) from public, anon;
grant execute on function public.fn_dashboard_transferencias(uuid, timestamptz, timestamptz, uuid, text) to authenticated, service_role;
revoke all on function public.fn_dashboard_ia(uuid, timestamptz, timestamptz, timestamptz, timestamptz, uuid, text) from public, anon, authenticated;
grant execute on function public.fn_dashboard_ia(uuid, timestamptz, timestamptz, timestamptz, timestamptz, uuid, text) to service_role;
revoke all on function public.fn_dashboard_atendimento(uuid, timestamptz, timestamptz, timestamptz, timestamptz, uuid, boolean, text, boolean) from public, anon;
grant execute on function public.fn_dashboard_atendimento(uuid, timestamptz, timestamptz, timestamptz, timestamptz, uuid, boolean, text, boolean) to authenticated, service_role;
revoke all on function public.fn_dashboard_conversas(uuid, text, timestamptz, timestamptz, text, uuid, uuid, boolean, text, boolean, text, integer) from public, anon;
grant execute on function public.fn_dashboard_conversas(uuid, text, timestamptz, timestamptz, text, uuid, uuid, boolean, text, boolean, text, integer) to authenticated, service_role;

do $f$ begin perform public.fn_aplicar_travas_de_suporte(); end $f$;

notify pgrst, 'reload schema';
