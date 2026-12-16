-- manifest: **O limite de automações do plano passa a contar as regras (`automation_rules`).** Contava os fluxos `crm_automation` do motor de Follow-up, que sai. Empresa acima do teto mantém o que tem e só não cria novas. A conversão dos fluxos não é barrada (`app.conversao_de_followup`, que só quem fala direto com o Postgres consegue ligar).

create or replace function public.fn_trava_automacoes_do_plano()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limite integer;
  v_em_uso integer;
begin
  if tg_op = 'UPDATE' and new.organization_id is not distinct from old.organization_id then
    return new;
  end if;
  -- A virada (scripts/converter-followups.ts) troca um fluxo que já existia por uma regra.
  if coalesce(current_setting('app.conversao_de_followup', true), '') = 'on' then
    return new;
  end if;
  v_limite := public.fn_limite_do_plano(new.organization_id, 'automacoes');
  if v_limite is null then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(new.organization_id::text, 2286));
  select count(*) into v_em_uso
    from public.automation_rules r
   where r.organization_id = new.organization_id and r.id <> new.id;
  if v_em_uso >= v_limite then
    perform public.fn_recusa_limite_do_plano('automacoes', v_limite, v_em_uso);
  end if;
  return new;
end;
$$;

revoke execute on function public.fn_trava_automacoes_do_plano() from public, anon, authenticated;

drop trigger if exists trg_trava_automacoes_do_plano on public.followup_flow_pointers;
drop trigger if exists trg_trava_automacoes_do_plano on public.automation_rules;
create trigger trg_trava_automacoes_do_plano
  before insert or update of organization_id on public.automation_rules
  for each row execute function public.fn_trava_automacoes_do_plano();
