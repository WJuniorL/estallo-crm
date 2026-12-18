-- manifest: **Ganhos do contato.** `contacts` ganha `won_total_cents`, `won_priced_count`, `won_avg_cents` (gerada) e `last_won_at`, mantidas por gatilho a partir dos leads `won`; a lista de Contatos mostra "Valor já gasto", "Ticket médio" e "Último ganho" e ordena por eles. Fonte da verdade: `crm_leads` (status = 'won'); as colunas são cache recalculável.
--
-- QUEM É A FONTE: `crm_leads` onde `status = 'won'`. `won_total_cents` soma `value_cents`; `won_priced_count` conta só os ganhos
-- COM valor (é o divisor do ticket médio — ganho sem valor não puxa a média para baixo); `last_won_at` é o maior `closed_at`.
-- O gatilho recalcula o contato do lead (e o ANTERIOR, quando o lead troca de contato — é o caso da fusão de duplicados).
-- Contato anonimizado fica de fora: a trava de redação (`trg_contact_redaction_lock`) existe justamente para ele não ser reescrito.

alter table public.contacts add column if not exists won_total_cents bigint not null default 0;
alter table public.contacts add column if not exists won_priced_count integer not null default 0;
alter table public.contacts add column if not exists last_won_at timestamptz;
alter table public.contacts add column if not exists won_avg_cents bigint
  generated always as (case when won_priced_count > 0 then round(won_total_cents::numeric / won_priced_count)::bigint end) stored;

comment on column public.contacts.won_total_cents is 'Soma de crm_leads.value_cents dos leads ganhos do contato. Cache de crm_leads (fn_recalcular_ganhos_do_contato).';
comment on column public.contacts.last_won_at is 'Maior closed_at entre os leads ganhos do contato. Cache de crm_leads.';

create or replace function public.fn_recalcular_ganhos_do_contato(p_contact uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_total bigint;
  v_priced integer;
  v_last timestamptz;
begin
  if p_contact is null then
    return;
  end if;
  select coalesce(sum(l.value_cents), 0), count(l.value_cents)::integer, max(l.closed_at)
    into v_total, v_priced, v_last
    from public.crm_leads l
   where l.contact_id = p_contact
     and l.status = 'won';
  update public.contacts c
     set won_total_cents = v_total,
         won_priced_count = v_priced,
         last_won_at = v_last
   where c.id = p_contact
     and not c.is_anonymized
     and (c.won_total_cents, c.won_priced_count, c.last_won_at)
         is distinct from (v_total, v_priced, v_last);
end;
$$;

revoke execute on function public.fn_recalcular_ganhos_do_contato(uuid) from public, anon, authenticated;

create or replace function public.fn_lead_atualiza_ganhos_do_contato()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    perform public.fn_recalcular_ganhos_do_contato(old.contact_id);
  end if;
  if tg_op in ('INSERT', 'UPDATE')
     and (tg_op = 'INSERT' or new.contact_id is distinct from old.contact_id) then
    perform public.fn_recalcular_ganhos_do_contato(new.contact_id);
  end if;
  return null;
end;
$$;

revoke execute on function public.fn_lead_atualiza_ganhos_do_contato() from public, anon, authenticated;

drop trigger if exists trg_lead_atualiza_ganhos_do_contato on public.crm_leads;
create trigger trg_lead_atualiza_ganhos_do_contato
  after insert or delete or update of status, value_cents, closed_at, contact_id on public.crm_leads
  for each row execute function public.fn_lead_atualiza_ganhos_do_contato();

-- Backfill idempotente: o que já foi ganho antes desta migration.
update public.contacts c
   set won_total_cents = g.total,
       won_priced_count = g.priced,
       last_won_at = g.ultimo
  from (
    select l.contact_id,
           coalesce(sum(l.value_cents), 0) as total,
           count(l.value_cents)::integer as priced,
           max(l.closed_at) as ultimo
      from public.crm_leads l
     where l.status = 'won' and l.contact_id is not null
     group by l.contact_id
  ) g
 where c.id = g.contact_id
   and not c.is_anonymized
   and (c.won_total_cents, c.won_priced_count, c.last_won_at) is distinct from (g.total, g.priced, g.ultimo);

create index if not exists contacts_org_won_total_idx on public.contacts (organization_id, won_total_cents desc);
create index if not exists contacts_org_last_won_idx on public.contacts (organization_id, last_won_at desc nulls last);
