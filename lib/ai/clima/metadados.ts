/**
 * AS CHAVES DO CLIMA — o que o worker grava em `messages.metadata` e manda no
 * `ai.sentiment_alert`, num lugar só.
 *
 * O worker escreve; a passagem para humano lê o motor. Com o literal em cada
 * ponta, renomear a chave de um lado deixava os testes dos dois verdes e quem
 * lê em `null` para sempre, sem erro: caminho jsonb ausente volta `null`
 * (anti-pattern 6, `jsonb` sem schema central).
 *
 * Este arquivo morava em `lib/ai/decisao/`, com a segunda camada de decisão que
 * saiu do produto em 09/12/2026 (migration 0726). Ele NÃO era dela: as três
 * chaves que sobraram descrevem a medição de sempre, e por isso o módulo mudou
 * de casa em vez de sair junto.
 */
export const CHAVES_DO_CLIMA = {
  /** A nota que decidiu, de 0 (irritado) a 1. */
  nota: "sentiment_score",
  /** Quem mediu a nota que decidiu. */
  motor: "sentiment_engine",
  /**
   * O limiar COM O QUAL a nota foi cortada naquela decisão — o
   * `config.sentiment_threshold` do agente da conversa (#2216), ou o padrão do
   * produto. Sem esta chave, um agente em 0,1 teria a conta medida contra 0,3.
   * Mensagem gravada antes do #2219 não tem a chave — quem lê cai no padrão.
   */
  limiar: "sentiment_threshold",
} as const;

/**
 * Quem mediu o clima. Houve um segundo motor ao lado deste (`"jev"`), removido
 * em 09/12/2026; a união de um só valor fica porque a chave é GRAVADA em
 * `messages.metadata` e lida de volta: linha histórica continua trazendo o
 * valor antigo, e o tipo diz o que o produto escreve HOJE.
 */
export type MotorDoClima = "llm";
