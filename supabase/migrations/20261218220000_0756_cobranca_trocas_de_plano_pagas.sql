-- manifest: cobranca_trocas_de_plano + fn_cobranca_aplicar_troca_paga: quem sobe de plano paga a diferença proporcional e o plano novo só vale com o pagamento confirmado, uma vez por sessão
-- Quem SOBE de plano paga a diferença proporcional ao que falta do período, e o
-- plano novo só vale quando o pagamento é confirmado. Uma linha por tentativa;
-- a chave é a sessão de pagamento: dois avisos, uma aplicação (mesmo molde de
-- fn_otis_creditar_recarga). Só o service_role: o link de pagamento não é de membro.
create table if not exists public.cobranca_trocas_de_plano (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  plano_origem_id uuid not null references public.cobranca_planos(id),
  plano_destino_id uuid not null references public.cobranca_planos(id),
  valor_cents integer not null check (valor_cents > 0),
  sessao_id text,
  url text,
  expira_em timestamptz not null,
  estado text not null default 'aberta' check (estado in ('aberta', 'aplicada', 'expirada')),
  created_at timestamptz not null default now(),
  aplicada_em timestamptz
);

comment on table public.cobranca_trocas_de_plano is
  'Troca de plano para cima, paga pela diferença proporcional. url nula com expira_em no futuro = reserva de quem está gerando o link. Só o service_role.';

create unique index if not exists cobranca_trocas_sessao_uidx
  on public.cobranca_trocas_de_plano (organization_id, sessao_id) where sessao_id is not null;
create unique index if not exists cobranca_trocas_uma_aberta_uidx
  on public.cobranca_trocas_de_plano (organization_id) where estado = 'aberta';

alter table public.cobranca_trocas_de_plano enable row level security;
revoke all on public.cobranca_trocas_de_plano from anon, authenticated;
grant select, insert, update, delete on public.cobranca_trocas_de_plano to service_role;

-- Aplica o plano pago. Idempotente pela sessão: o segundo aviso devolve 'ja_aplicada'.
-- Sobe o plano_id (o gatilho de Otis Coins concede a franquia nova) e descarta um
-- downgrade agendado, que o pagamento de agora substitui.
create or replace function public.fn_cobranca_aplicar_troca_paga(p_org uuid, p_sessao text)
returns text
  language plpgsql
  security definer
  set search_path to 'public', 'pg_temp'
as $$
declare
  v public.cobranca_trocas_de_plano;
begin
  select * into v from public.cobranca_trocas_de_plano
   where organization_id = p_org and sessao_id = p_sessao for update;
  if not found then return 'desconhecida'; end if;
  if v.estado = 'aplicada' then return 'ja_aplicada'; end if;

  update public.cobranca_assinaturas
     set plano_id = v.plano_destino_id, plano_agendado_id = null, updated_at = now()
   where organization_id = p_org and estado <> 'cancelada';
  if not found then return 'sem_assinatura'; end if;

  update public.cobranca_trocas_de_plano set estado = 'aplicada', aplicada_em = now() where id = v.id;
  return 'aplicada';
end $$;

revoke execute on function public.fn_cobranca_aplicar_troca_paga(uuid, text) from public, anon, authenticated;
grant execute on function public.fn_cobranca_aplicar_troca_paga(uuid, text) to service_role;
