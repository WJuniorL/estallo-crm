-- manifest: o Otis passa a propor a ALTERAÇÃO de uma automação, além da criação — a ação nova entra no check de otis_propostas.
alter table public.otis_propostas
  drop constraint if exists otis_propostas_acao_check;
alter table public.otis_propostas
  add constraint otis_propostas_acao_check check (acao in ('criar_funil', 'criar_agente', 'criar_automacao', 'editar_automacao'));
