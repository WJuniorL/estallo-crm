-- manifest: remove as observações do Jev e o expurgo delas — a segunda camada de decisão (TypeSafe) saiu do produto, e a tabela nunca recebeu linha em produção.
--
-- ═══ POR QUE ESTA MIGRATION EXISTE ═══
--
-- O Jev (System One / TypeSafe) era uma camada de OPINIÃO ao lado dos
-- classificadores do produto: ele era perguntado em paralelo, gravava o rótulo
-- dele ao lado do nosso em `jev_observacoes`, e em algumas tarefas podia passar
-- a decidir. A camada de IA do produto passou a ser inteiramente da plataforma
-- (um modelo, uma chave, uma configuração central), e o Jev saiu.
--
-- ═══ POR QUE APAGAR A TABELA, E NÃO SÓ PARAR DE ESCREVER NELA ═══
--
-- Ela só existe para responder "posso deixar o Jev decidir esta tarefa?". Sem o
-- Jev a pergunta não existe, e o que sobraria é uma tabela vazia com um
-- varredor de retenção próprio (`fn_expurgar_observacoes_do_jev`, chamada em
-- lotes pelo cron `data-retention`) rodando todo dia para nada — mais um piso
-- de retenção a manter, com dono inexistente.
--
-- O Jev exigia credencial `typesafe` ativa e validada para ser perguntado
-- (`lib/ai/decisao/credencial.ts`). Medido em 09/12/2026 no banco de produção:
-- zero credenciais `typesafe`, zero linhas em `jev_observacoes`, zero chamadas
-- com `provider = 'typesafe'` em `llm_calls` (de 1.455). A tabela nunca recebeu
-- uma linha.
--
-- A linha não guardava texto de cliente — só rótulos e se concordaram —, então
-- o apagamento não alcança dado pessoal nem histórico de atendimento.
--
-- ═══ O QUE NÃO SAI, DE PROPÓSITO ═══
--
--  - `agent_inbox_items_kind_check` mantém `jev_pedido_de_humano`: o valor pode
--    existir em linha histórica de clone, e tirá-lo do CHECK quebraria o
--    `update.sh` de quem a tem.
--  - `jev_router_decisions` NÃO É SÓ DO JEV, apesar do nome: ela guarda o
--    resultado real do roteamento (`intent_tradicional`, `intent_final`,
--    `agent_id_final`, `confianca_final`, `tempo_total_ms`) e a REVISÃO HUMANA
--    dele (`revisao`, `agent_id_esperado`, `revisado_por`, `revisado_em`). A
--    tela de Resultados de roteamento vive dela, e apagá-la destruiria uma
--    funcionalidade que não tem nada a ver com o Jev. Fica, com o nome feio e
--    com os CHECKs como estão — eles aceitam os valores que seguimos
--    escrevendo (`tradicional_comparacao`, `tradicional`). Renomear tabela,
--    policy, código e tela é um PR próprio, se algum dia valer.
--  - `fn_expurgar_observacoes_do_jev(int,int)` segue existindo, com o MESMO
--    nome e a mesma assinatura, varrendo agora só `jev_router_decisions`.
--    Renomeá-la obrigaria a mexer no cron, e renomear o knob
--    `JEV_OBSERVACOES_RETENTION_DAYS` obrigaria o operador da VPS a editar o
--    `.env` à mão numa atualização — o que a doutrina de packaging proíbe.
--    Nome feio é mais barato que atualização que pede edição manual.
-- A constraint cai nomeada, antes da tabela: a cerca que compara cadeia e baseline
-- lê `drop constraint` como a morte da constraint, e `drop table` ela não lê.
alter table if exists public.jev_observacoes drop constraint if exists jev_observacoes_estado_check;
drop table if exists public.jev_observacoes;

-- O expurgo, redefinido ANTES do drop: mesmo nome, mesma assinatura, varrendo
-- só as decisões do roteador. `create or replace` e corpo plpgsql (ligação
-- tardia) tornam a ordem segura em qualquer sentido, mas assim o banco nunca
-- fica com uma função que referencia tabela inexistente.
create or replace function public.fn_expurgar_observacoes_do_jev(
  p_retencao_dias int default null,
  p_limite int default null
) returns int
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_dias int := greatest(coalesce(p_retencao_dias, 90), 30);
  v_limite int := least(greatest(coalesce(p_limite, 1000), 1), 10000);
  v_decisoes int;
begin
  with vencidas as (
    select id from public.jev_router_decisions
     where created_at < now() - make_interval(days => v_dias)
     order by created_at limit v_limite
  )
  delete from public.jev_router_decisions d using vencidas v where d.id = v.id;
  get diagnostics v_decisoes = row_count;
  return v_decisoes;
end;
$$;
revoke all on function public.fn_expurgar_observacoes_do_jev(int,int) from public;
revoke execute on function public.fn_expurgar_observacoes_do_jev(int,int) from anon, authenticated;
grant execute on function public.fn_expurgar_observacoes_do_jev(int,int) to service_role;
