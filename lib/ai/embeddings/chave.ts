/**
 * A CHAVE QUE INDEXA E CONSULTA O MATERIAL — é a da instalação.
 *
 * Ordem: gateway (`AI_GATEWAY_API_KEY`) → `OPENAI_API_KEY` → `OPENROUTER_API_KEY`.
 * As três entregam o MESMO vetor: o modelo é fixo, `text-embedding-3-small` em
 * 1536 dimensões.
 *
 * Indexação e busca são coordenadas de um mesmo mapa: a versão de índice grava
 * com que modelo foi calculada (`ai_knowledge_versions.embedding_model`) e a
 * busca filtra por ele. Base indexada por outro modelo (o antigo caminho do
 * Google) é reenfileirada pela migration 0733 — até o indexador passar, a busca
 * não a enxerga, em vez de compará-la errado.
 */
import { OPENROUTER_BASE_URL } from "@/lib/ai/gateway";
import { env } from "@/lib/env";

/** Os dois pontos de IA que consomem embedding (`lib/ai/pontos/registro.ts`). */
export type PontoDeEmbedding = "embedding_indexar" | "embedding_consultar";

/** Pin de contrato: o mesmo modelo dos dois lados, com a mesma dimensão. */
export const MODELO_DE_EMBEDDING = "openai/text-embedding-3-small";
export const DIMENSOES_DO_EMBEDDING = 1536;

export interface ChaveDeEmbedding {
  /** Plaintext. Vive só no escopo de quem chamou — nunca logada nem persistida. */
  apiKey: string | null;
  /** `null` = falar direto com a OpenAI, quando não houver gateway. */
  baseUrl: string | null;
  provedor: "openai" | "openrouter" | "gateway";
  /** Quando true, a chamada vai pelo gateway (o SDK lê a chave do process.env). */
  viaGateway: boolean;
}

/** A chave da instalação, ou `null` quando não há nenhuma. */
export function resolverChaveDeEmbedding(): ChaveDeEmbedding | null {
  if (env.AI_GATEWAY_API_KEY) {
    return { apiKey: null, baseUrl: env.AI_GATEWAY_BASE_URL || null, provedor: "gateway", viaGateway: true };
  }
  if (env.OPENAI_API_KEY) {
    return { apiKey: env.OPENAI_API_KEY, baseUrl: null, provedor: "openai", viaGateway: false };
  }
  if (env.OPENROUTER_API_KEY) {
    return { apiKey: env.OPENROUTER_API_KEY, baseUrl: OPENROUTER_BASE_URL, provedor: "openrouter", viaGateway: false };
  }
  return null;
}
