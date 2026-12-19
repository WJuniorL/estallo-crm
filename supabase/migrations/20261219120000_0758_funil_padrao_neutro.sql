-- manifest: O funil que nasce em toda organização nova deixa de ser de e-commerce ("Pedidos", "Carrinho abandonado") e passa a ser o neutro "Funil de vendas" (Novo lead → Em contato → Qualificado → Proposta enviada → Negociação → Ganho/Perdido); `fn_ligar_funil_pulado` reconhece as etapas dos dois quadros. Organizações existentes não mudam.
-- 0758 — funil padrão neutro.
--
-- O gatilho `trg_seed_default_pipeline_for_org` semeava, em TODA organização, um
-- funil de e-commerce: uma clínica, uma agência ou uma imobiliária abria o produto
-- e via "Carrinho abandonado" e "Aguardando pagamento". O Estallo não é e-commerce
-- (decisão do dono do produto), e o card do funil é sempre "Lead".
--
-- O QUE MUDA: só o que o gatilho semeia a partir de agora. Funis já criados não
-- são tocados (nem renomeados, nem reordenados): é dado do tenant.
--
-- O quadro novo: Funil de vendas (slug `funil_de_vendas`), 7 etapas —
-- Novo lead, Em contato, Qualificado, Proposta enviada, Negociação, Ganho (is_won),
-- Perdido (is_lost).
--
-- `fn_ligar_funil_pulado` (0621) liga, ao PULAR o passo do funil no onboarding, as
-- etapas semeadas ao passo equivalente do agente. Passa a reconhecer as do quadro
-- novo (`negociacao` → negotiating, `ganho` → won, `perdido` → lost) SEM perder as
-- do antigo, porque organizações criadas antes desta migration ainda têm o quadro
-- de e-commerce como padrão e podem pular o passo depois.
--
-- Idempotente: só `create or replace function`. Não cria função nova (o grant que
-- as duas já têm se mantém), então não reabre a varredura de `anon`.
create or replace function public.fn_seed_default_pipeline_for_org() returns trigger
  language plpgsql
  set search_path to 'public', 'pg_temp'
as $$
declare
  v_pipeline_id uuid;
  v_position numeric := 1000;
  r record;
begin
  insert into public.crm_pipelines (organization_id, name, slug, is_default, position)
  values (new.id, 'Funil de vendas', 'funil_de_vendas', true, 1000)
  returning id into v_pipeline_id;

  for r in
    select * from (values
      ('Novo lead',        'novo_lead',        false, false),
      ('Em contato',       'em_contato',       false, false),
      ('Qualificado',      'qualificado',      false, false),
      ('Proposta enviada', 'proposta_enviada', false, false),
      ('Negociação',      'negociacao',       false, false),
      ('Ganho',            'ganho',            true,  false),
      ('Perdido',          'perdido',          false, true)
    ) as t(stage_name, stage_slug, won, lost)
  loop
    insert into public.crm_stages (organization_id, pipeline_id, name, slug, position, is_won, is_lost)
    values (new.id, v_pipeline_id, r.stage_name, r.stage_slug, v_position, r.won, r.lost);
    v_position := v_position + 1000;
  end loop;

  return new;
end$$;

create or replace function public.fn_ligar_funil_pulado() returns trigger
  language plpgsql
  security definer
  set search_path to 'public', 'pg_temp'
as $$
declare
  v_pipeline_id uuid;
begin
  -- Só o funil PADRÃO: é o que o gatilho de criação semeou e é onde o passo
  -- pulado deixa a pessoa. Um funil que ela montou depois é mapeamento dela.
  select id
    into v_pipeline_id
    from public.crm_pipelines
   where organization_id = new.id
     and is_default
     and coalesce(is_archived, false) = false
   order by position
   limit 1;

  if v_pipeline_id is null then
    return new;
  end if;

  update public.crm_stages s
     set agent_stage_hint = v.hint
    from (values
           -- quadro neutro (0758)
           ('negociacao',           'negotiating'),
           ('ganho',                'won'),
           ('perdido',              'lost'),
           -- quadro de e-commerce das organizações criadas antes da 0758
           ('aguardando_pagamento', 'negotiating'),
           ('pago',                 'won'),
           ('cancelado',            'lost')
         ) as v(slug, hint)
   where s.pipeline_id = v_pipeline_id
     and s.slug = v.slug
     and s.agent_stage_hint is null
     -- CHECK crm_stages_hint_coerente_com_won_lost: um estágio que já não é de
     -- ganho/perda não recebe o hint de ganho/perda.
     and (v.hint <> 'won' or s.is_won)
     and (v.hint <> 'lost' or s.is_lost)
     -- uniq_crm_stages_pipeline_hint: quem mapeou primeiro ficou com o passo,
     -- e o pular não pode levantar erro por causa disso.
     and not exists (
           select 1
             from public.crm_stages ocupada
            where ocupada.pipeline_id = s.pipeline_id
              and ocupada.agent_stage_hint = v.hint
              and coalesce(ocupada.is_archived, false) = false
         );

  return new;
end$$;
