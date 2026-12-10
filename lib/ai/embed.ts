/**
 * Embedding do RAG — indexação e busca, o mesmo modelo dos dois lados.
 *
 * A chave é a da instalação (`lib/ai/embeddings/chave.ts`).
 */

import { createOpenAI } from "@ai-sdk/openai";
import { embed } from "ai";

import {
  DIMENSOES_DO_EMBEDDING,
  MODELO_DE_EMBEDDING,
  resolverChaveDeEmbedding,
  type ChaveDeEmbedding,
  type PontoDeEmbedding,
} from "@/lib/ai/embeddings/chave";
import { registrarUsoDeEmbedding } from "@/lib/ai/embeddings/registrar-uso";
import { gatewayHeaders, type ModelId } from "@/lib/ai/gateway";
import { IA_NAO_CONFIGURADA } from "@/lib/ai/modelo-da-plataforma";

export interface EmbedOptions {
  organizationId: string;
  /** Qual ponto de IA está chamando. */
  ponto?: PontoDeEmbedding;
  /** Chave já resolvida (o indexador resolve uma vez para N trechos). */
  chave?: ChaveDeEmbedding;
  model?: ModelId;
}

export interface EmbedResult {
  embedding: number[];
  promptTokens: number;
  model: string;
}

/** Instalação sem chave de embedding: tipo próprio para quem chama mostrar a tela certa. */
export class SemChaveDeEmbeddingError extends Error {
  readonly code = "embedding_sem_chave";
  constructor(readonly organizationId: string) {
    super(IA_NAO_CONFIGURADA);
    this.name = "SemChaveDeEmbeddingError";
  }
}

export async function embedText(
  content: string,
  opts: EmbedOptions,
): Promise<EmbedResult> {
  const chave = opts.chave ?? resolverChaveDeEmbedding();
  if (!chave) {
    throw new SemChaveDeEmbeddingError(opts.organizationId);
  }

  const modelId = String(opts.model ?? MODELO_DE_EMBEDDING);

  // COM gateway: a string `openai/text-embedding-3-small` é roteada por ele, que
  // lê `AI_GATEWAY_API_KEY` do process.env. Headers vão junto p/ observabilidade
  // por tenant + ZDR.
  //
  // SEM gateway: precisa ser um provider EXPLÍCITO. Passar a string com
  // barra aqui não cai no OpenAI direto — no AI SDK, id com barra é resolvido
  // pelo gateway da Vercel mesmo sem chave, entrando no plano anônimo, cujo teto
  // devolve `GatewayRateLimitError`. OpenAI direto usa id sem prefixo; OpenRouter
  // recebe o slug completo que a API de embeddings dela exige.
  const resolvido = chave.viaGateway
    ? modelId
    : createOpenAI({
        apiKey: chave.apiKey ?? "",
        ...(chave.baseUrl ? { baseURL: chave.baseUrl } : {}),
      }).textEmbeddingModel(
        chave.provedor === "openrouter" ? modelId : modelId.replace(/^openai\//, ""),
      );

  const inicio = Date.now();
  const result = await embed({
    model: resolvido,
    value: content,
    headers: chave.viaGateway
      ? gatewayHeaders({ organizationId: opts.organizationId })
      : undefined,
  });

  // Dimensão asserida a cada chamada: divergir de modelo quebra o recall em
  // SILÊNCIO (os vetores deixam de ser comparáveis), e uma chamada recusada é
  // infinitamente melhor que um acervo que responde errado com nota alta.
  if (result.embedding.length !== DIMENSOES_DO_EMBEDDING) {
    throw new Error(
      `embedding com ${result.embedding.length} dimensões, esperado ${DIMENSOES_DO_EMBEDDING} ` +
        `(pin de contrato ${modelId}) — recall quebraria em silêncio`,
    );
  }

  // EmbedResult.embedding is `number[]` for single-value embed.
  const promptTokens =
    (result.usage as { tokens?: number; promptTokens?: number } | undefined)?.tokens ??
    (result.usage as { tokens?: number; promptTokens?: number } | undefined)?.promptTokens ??
    0;

  // A consulta se registra aqui. A indexação, não: quem indexa soma os trechos e
  // grava uma linha por documento.
  if (opts.ponto === "embedding_consultar") {
    void registrarUsoDeEmbedding({
      organizationId: opts.organizationId,
      purpose: "embedding_consultar",
      model: modelId,
      tokens: promptTokens,
      latencyMs: Date.now() - inicio,
    });
  }

  return { embedding: result.embedding, promptTokens, model: modelId };
}
