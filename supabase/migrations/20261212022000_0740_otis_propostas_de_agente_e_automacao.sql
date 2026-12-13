-- manifest: permite propostas de rascunho de agente e de automação desativada, além de funis.

alter table public.otis_propostas
  drop constraint if exists otis_propostas_acao_check;
alter table public.otis_propostas
  add constraint otis_propostas_acao_check check (acao in ('criar_funil', 'criar_agente', 'criar_automacao'));
