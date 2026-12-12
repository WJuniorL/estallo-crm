/**
 * Preço FIXO em Otis Coins por operação visível — fonte única.
 *
 * O cliente não precisa entender tokens, histórico nem base de conhecimento para
 * prever o gasto: uma ação custa sempre o mesmo. O custo real do provedor
 * continua medido em `llm_calls.cost_cents`; este número é o que se cobra.
 *
 * A chave é o `purpose` de `llm_calls` (id do ponto em `lib/ai/pontos/registro.ts`).
 * Zero = embutido na ação que disparou a chamada, ou trabalho da plataforma.
 * Uma ação cobra UMA vez por job: retry e correção não cobram de novo (trigger
 * `trg_llm_calls_uma_cobranca_por_job`).
 */
export const PRECO_EM_COINS: Readonly<Record<string, number>> = {
  // resposta ao cliente
  agent_turn: 5,
  bot_respond: 5,
  // ajuda ao atendente
  draft_suggestion: 2,
  case_chat: 2,
  proposal_assistant: 5,
  proposal_fill_from_conversation: 2,
  proposal_template_import: 2,
  // pergunta ao assistente Otis: uma cobrança por pergunta
  assistente_otis: 5,
  // follow-up e automação
  followup_classify: 2,
  followup_extract: 2,
  followup_decide_timing: 2,
  automation_ai_message: 2,
  // mídia
  transcricao_de_audio: 3,
  visao_de_imagem: 2,
  // base de conhecimento: por DOCUMENTO indexado
  embedding_indexar: 2,
  // montar e testar
  agent_preview: 3,
  teste_de_agente: 3,
  prospecting_agent_setup_chat: 5,
  // embutidos na resposta
  operator_turn: 0,
  intent_router: 0,
  stage_classifier: 0,
  sentiment_classify: 0,
  jailbreak_detect: 0,
  promise_semantic: 0,
  compaction: 0,
  flush: 0,
  checkpoint: 0,
  conversion_value_from_conversation: 0,
  embedding_consultar: 0,
  contagem_de_tokens: 0,
  // plataforma e diagnóstico
  flow_validate: 0,
  flywheel_judge: 0,
  flywheel_distiller: 0,
  connection_test: 0,
  onboarding_funil: 0,
};

/** Chamada que falhou não cobra; `purpose` fora da tabela também não. */
export function coinsDaChamada(purpose: string, falhou = false): number {
  return falhou ? 0 : (PRECO_EM_COINS[purpose] ?? 0);
}
