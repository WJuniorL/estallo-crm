-- 0735 — o assistente Otis responde de verdade.
-- manifest: llm_calls.otis_pergunta_id (uma cobrança por pergunta, mesmo com o evento reentregue), llm_calls.origem_do_consumo (gerada: agente | assistente_otis) e otis_propostas (ação proposta pelo assistente, de uso único, com expiração, só o servidor lê).

alter table public.llm_calls add column if not exists otis_pergunta_id uuid;

comment on column public.llm_calls.otis_pergunta_id is
  'Mensagem do usuário que esta chamada do assistente Otis respondeu. Chave de cobrança: uma pergunta cobra uma vez.';

-- Calculada de `purpose`: nenhum emissor precisa escrever, e não há como divergir.
alter table public.llm_calls add column if not exists origem_do_consumo text
  generated always as (case when purpose = 'assistente_otis' then 'assistente_otis' else 'agente' end) stored;

create index if not exists idx_llm_calls_otis_pergunta
  on public.llm_calls (organization_id, otis_pergunta_id) where otis_pergunta_id is not null;
-- O teto diário de perguntas conta por aqui.
create index if not exists idx_llm_calls_assistente_otis
  on public.llm_calls (organization_id, created_at) where purpose = 'assistente_otis';

create or replace function public.fn_llm_calls_uma_cobranca_por_job()
returns trigger
  language plpgsql
  set search_path to 'public', 'pg_temp'
as $$
begin
  if exists (select 1 from public.llm_calls c
              where c.organization_id = new.organization_id
                and c.purpose = new.purpose
                and c.coins > 0
                and (c.job_id = new.job_id or c.otis_pergunta_id = new.otis_pergunta_id)) then
    new.coins := 0;
  end if;
  return new;
end $$;

revoke execute on function public.fn_llm_calls_uma_cobranca_por_job() from public, anon;

drop trigger if exists trg_llm_calls_uma_cobranca_por_job on public.llm_calls;
create trigger trg_llm_calls_uma_cobranca_por_job
  before insert on public.llm_calls
  for each row when (new.coins > 0 and (new.job_id is not null or new.otis_pergunta_id is not null))
  execute function public.fn_llm_calls_uma_cobranca_por_job();

-- O assistente só PROPÕE; quem executa é a rota de confirmação, com a sessão da
-- pessoa. Os dados que valem são os daqui, nunca os que o navegador mandar.
create table if not exists public.otis_propostas (
  pergunta_id uuid primary key references public.messages(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  acao text not null check (acao in ('criar_funil')),
  dados jsonb not null,
  expira_em timestamptz not null,
  usada_em timestamptz,
  created_at timestamptz not null default now()
);

comment on table public.otis_propostas is
  'Ação proposta pelo assistente Otis (migration 0735), à espera da confirmação de quem perguntou: uso único e com expiração. Só o servidor lê e escreve.';

create index if not exists idx_otis_propostas_org on public.otis_propostas (organization_id);

alter table public.otis_propostas enable row level security;
revoke all on public.otis_propostas from public, anon, authenticated;
grant select, insert, update, delete on public.otis_propostas to service_role;

notify pgrst, 'reload schema';
