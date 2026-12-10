-- 0730 — tetos por plano nas configurações do agente.
-- manifest: cobranca_planos ganha os tetos do agente (ações por atendimento, mensagens e tamanho do histórico, trechos da base), lidos por fn_limite_do_plano; o preço por operação é fixo e o teto segura o gasto de cada uma. Nulo = sem teto.
--
-- Só as quatro configurações que o motor lê. Com a cobrança desligada ou a org
-- isenta, fn_limite_do_plano devolve nulo e nada muda.
--
-- Idempotente. O backfill só preenche o que está nulo.

alter table public.cobranca_planos
  add column if not exists max_passos_agente integer check (max_passos_agente >= 1),
  add column if not exists max_mensagens_historico integer check (max_mensagens_historico >= 0),
  add column if not exists max_tokens_historico integer check (max_tokens_historico >= 0),
  add column if not exists max_trechos_base integer check (max_trechos_base >= 1);

update public.cobranca_planos
   set max_passos_agente = case nome when 'Essencial' then 10 when 'Profissional' then 15 else 25 end,
       max_mensagens_historico = case nome when 'Essencial' then 20 when 'Profissional' then 50 else 100 end,
       max_tokens_historico = case nome when 'Essencial' then 8000 when 'Profissional' then 16000 else 32000 end,
       max_trechos_base = case nome when 'Essencial' then 5 when 'Profissional' then 10 else 20 end
 where nome in ('Essencial', 'Profissional', 'Escala')
   and max_passos_agente is null
   and max_mensagens_historico is null
   and max_tokens_historico is null
   and max_trechos_base is null;

create or replace function public.fn_limite_do_plano(p_org uuid, p_recurso text)
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_plano public.cobranca_planos%rowtype;
begin
  if p_recurso is null or p_recurso not in ('assentos', 'canais', 'ia_usd_cents', 'pipelines', 'etapas', 'leads', 'automacoes', 'webhooks', 'agente_passos', 'agente_mensagens', 'agente_tokens_historico', 'agente_trechos') then
    raise exception 'recurso_do_plano_invalido' using errcode = '22023';
  end if;
  if not public.fn_cobranca_ligada() then
    return null;
  end if;
  select p.* into v_plano
    from public.cobranca_assinaturas a
    join public.cobranca_planos p on p.id = a.plano_id
   where a.organization_id = p_org;
  if not found then
    return null;
  end if;
  return case p_recurso
    when 'assentos' then v_plano.max_assentos
    when 'canais' then v_plano.max_canais
    when 'pipelines' then v_plano.max_pipelines
    when 'etapas' then v_plano.max_etapas_por_pipeline
    when 'leads' then v_plano.max_leads
    when 'automacoes' then v_plano.max_automacoes
    when 'webhooks' then v_plano.max_webhooks
    when 'agente_passos' then v_plano.max_passos_agente
    when 'agente_mensagens' then v_plano.max_mensagens_historico
    when 'agente_tokens_historico' then v_plano.max_tokens_historico
    when 'agente_trechos' then v_plano.max_trechos_base
    else v_plano.teto_ia_usd_cents
  end;
end;
$$;

revoke execute on function public.fn_limite_do_plano(uuid, text) from public, anon, authenticated;
grant execute on function public.fn_limite_do_plano(uuid, text) to service_role;

notify pgrst, 'reload schema';
