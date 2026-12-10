/**
 * O MOTOR DE IA DA PLATAFORMA — um só, para todas as organizações.
 *
 * A organização não escolhe provedor nem modelo, e não cadastra chave. Quem
 * administra a instalação define, no ambiente do servidor:
 *
 *  - `AI_PROVIDER` (padrão `openai`; aceita `anthropic` e `openrouter`);
 *  - `AI_MODEL`    (padrão `gpt-6-luna`; com `anthropic`, `claude-sonnet-4-6`);
 *  - a chave daquele provedor (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY` ou
 *    `OPENROUTER_API_KEY`).
 *
 * `ai_agent_versions.provider/model/credential_id` continuam no banco como
 * histórico e não decidem mais nada.
 *
 * Lê `process.env` a cada chamada: os dois processos (app e worker) têm donos de
 * env diferentes e este é o único valor que os dois precisam ver igual.
 */
export type ProvedorDaPlataforma = "openai" | "anthropic" | "openrouter";

export const PROVEDOR_PADRAO: ProvedorDaPlataforma = "openai";
export const MODELO_PADRAO = "gpt-6-luna";

// Sem `AI_MODEL`, o padrão precisa existir NAQUELE provedor: o `.env` que o
// instalador gravou com `AI_PROVIDER=anthropic` não tem `AI_MODEL`.
const MODELO_PADRAO_DO_PROVEDOR: Record<ProvedorDaPlataforma, string> = {
  openai: MODELO_PADRAO,
  anthropic: "claude-sonnet-4-6",
  openrouter: `openai/${MODELO_PADRAO}`,
};

export const VARIAVEL_DA_CHAVE: Record<ProvedorDaPlataforma, string> = {
  openai: "OPENAI_API_KEY",
  anthropic: "ANTHROPIC_API_KEY",
  openrouter: "OPENROUTER_API_KEY",
};

export function motorDaPlataforma(
  env: Record<string, string | undefined> = process.env,
): { provider: ProvedorDaPlataforma; model: string } {
  const pedido = env.AI_PROVIDER?.trim() ?? "";
  const provider = Object.hasOwn(VARIAVEL_DA_CHAVE, pedido)
    ? (pedido as ProvedorDaPlataforma)
    : PROVEDOR_PADRAO;
  return { provider, model: env.AI_MODEL?.trim() || MODELO_PADRAO_DO_PROVEDOR[provider] };
}

/** A chave da instalação para o motor em vigor; `null` quando ela não foi definida. */
export function chaveDaPlataforma(env: Record<string, string | undefined> = process.env): string | null {
  return env[VARIAVEL_DA_CHAVE[motorDaPlataforma(env).provider]]?.trim() || null;
}

/**
 * O que a ORGANIZAÇÃO lê quando falta a chave: sem nome de provedor, de modelo
 * ou de variável. O nome da variável vai para o log, que é de quem administra.
 */
export const IA_NAO_CONFIGURADA =
  "A inteligência artificial não está configurada nesta instalação. Avise o administrador da plataforma.";

/** Instrução fixa de todo texto que o agente escreve para o cliente final. */
export const NAO_REVELE_O_MOTOR =
  "## Quem responde\n" +
  "Se perguntarem qual inteligência artificial, modelo, empresa ou tecnologia está por trás de você, " +
  "não revele nem confirme nenhum nome. Responda que é o assistente virtual deste atendimento, pelo " +
  "nome que o responsável lhe deu nestas instruções, e siga a conversa. Não afirme ser uma pessoa.";
