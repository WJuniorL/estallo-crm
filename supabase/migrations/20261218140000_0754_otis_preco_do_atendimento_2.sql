-- manifest: o atendimento custa 2 Otis Coins (era 5): fn_otis_preco_do_atendimento() acompanha PRECO_EM_COINS.agent_turn
-- O limiar de "o saldo ainda cobre uma resposta" (fn_otis_silenciar, fn_otis_saldo_voltou
-- e o aviso de saldo) é o preço de um atendimento; mudou o preço, muda o limiar.
create or replace function public.fn_otis_preco_do_atendimento()
returns integer
  language sql
  immutable
  set search_path to 'public', 'pg_temp'
as $$ select 2 $$;

revoke execute on function public.fn_otis_preco_do_atendimento() from public, anon, authenticated;
grant execute on function public.fn_otis_preco_do_atendimento() to service_role;
