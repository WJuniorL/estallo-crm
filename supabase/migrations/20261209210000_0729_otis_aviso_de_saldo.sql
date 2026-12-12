-- 0729 — o aviso de saldo de Otis Coins.
-- manifest: avisos otis_coins_baixo (20% da franquia) e otis_coins_zerado na Central, uma vez por ciclo, por trigger em otis_saldos; e-mail das categorias otis_coins e handoff ligado por padrão, com backfill único.

alter table public.agent_inbox_items
  drop constraint if exists agent_inbox_items_kind_check;

alter table public.agent_inbox_items
  add constraint agent_inbox_items_kind_check check (kind in (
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
    'other'
  ));

alter table public.otis_saldos
  add column if not exists avisou_baixo_em timestamptz,
  add column if not exists zerado_em timestamptz;

comment on column public.otis_saldos.zerado_em is
  'Quando o aviso de saldo acabado saiu neste ciclo (o débito zerou, ou o gate recusou a chamada). A virada limpa.';

-- Os avisos de saldo, uma vez por ciclo cada (reposição reabre): 20% da franquia concedida e zero.
-- Gera só o item da Central; push e e-mail saem do barramento (0442).
-- ponytail: 20% fixo; vira coluna quando o admin puder editar o limiar.
create or replace function public.fn_otis_avisar_saldo()
returns trigger
  language plpgsql
  security definer
  set search_path to 'public', 'pg_temp'
as $$
declare
  v_antes integer := old.franquia_coins + old.recarga_coins;
  v_agora integer := new.franquia_coins + new.recarga_coins;
  v_limiar integer := new.franquia_concedida / 5;
  v_virou boolean := new.ciclo_inicio is distinct from old.ciclo_inicio;
begin
  if v_virou then
    new.avisou_baixo_em := null;
    new.zerado_em := null;
  elsif v_agora < v_antes then
    if v_agora = 0 then
      new.zerado_em := coalesce(new.zerado_em, now());
    elsif v_agora <= v_limiar and new.zerado_em is null then
      new.avisou_baixo_em := coalesce(new.avisou_baixo_em, now());
    end if;
  end if;

  -- Saldo reposto sem virar o ciclo (upgrade, recarga): o aviso pode sair de novo.
  if not v_virou and v_agora > v_antes then
    if v_agora > 0 then new.zerado_em := null; end if;
    if v_agora > v_limiar then new.avisou_baixo_em := null; end if;
  end if;

  -- O saldo voltou (virada, upgrade, recarga): o aviso que deixou de valer se fecha.
  if v_virou or v_agora > v_antes then
    update public.agent_inbox_items set status = 'resolved', resolved_at = now()
     where organization_id = new.organization_id and status in ('open', 'ack')
       and ((kind = 'otis_coins_zerado' and v_agora > 0)
         or (kind = 'otis_coins_baixo' and v_agora > v_limiar));
  end if;

  if new.zerado_em is not null and old.zerado_em is null then
    -- Quem pulou direto para o zero recebe um aviso só, o de saldo acabado.
    new.avisou_baixo_em := coalesce(new.avisou_baixo_em, new.zerado_em);
    update public.agent_inbox_items set status = 'resolved', resolved_at = now()
     where organization_id = new.organization_id and status in ('open', 'ack') and kind = 'otis_coins_baixo';
    insert into public.agent_inbox_items (organization_id, kind, severity, title, body)
    values (new.organization_id, 'otis_coins_zerado', 'critical', 'Seus Otis Coins acabaram',
            'O saldo não cobre mais o trabalho da inteligência artificial. Veja o saldo em Uso de IA.');
  elsif new.avisou_baixo_em is not null and old.avisou_baixo_em is null then
    insert into public.agent_inbox_items (organization_id, kind, severity, title, body)
    values (new.organization_id, 'otis_coins_baixo', 'warn', 'Seus Otis Coins estão acabando',
            'Resta 20% ou menos do que o plano inclui no mês. Veja o saldo em Uso de IA.');
  end if;
  return new;
end $$;

revoke execute on function public.fn_otis_avisar_saldo() from public, anon, authenticated;

drop trigger if exists trg_otis_saldos_avisar on public.otis_saldos;
create trigger trg_otis_saldos_avisar
  before update on public.otis_saldos
  for each row execute function public.fn_otis_avisar_saldo();

-- O e-mail da categoria nova nasce ligado, inclusive para quem já é membro. `handoff`
-- entra junto: ficou fora do padrão da 0724. Roda UMA vez (o padrão da coluna é o
-- recibo), senão reaplicar religaria o que a pessoa desligou.
do $$
begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'user_organizations'
                and column_name = 'avisos_por_email' and column_default not like '%otis_coins%') then
    update public.user_organizations set avisos_por_email = array_append(avisos_por_email, 'handoff')
     where not (avisos_por_email @> array['handoff']);
    update public.user_organizations set avisos_por_email = array_append(avisos_por_email, 'otis_coins')
     where not (avisos_por_email @> array['otis_coins']);
    alter table public.user_organizations
      alter column avisos_por_email set default array['mention', 'lead_assigned', 'handoff', 'otis_coins']::text[];
  end if;
end $$;

notify pgrst, 'reload schema';
