/**
 * O gasto de embedding em `llm_calls`. Sem isto, indexar e buscar no material
 * custavam dinheiro e não apareciam em tela nenhuma.
 *
 * Quem indexa grava UMA linha por documento (soma dos trechos), porque a
 * cobrança é por documento. Nunca lança: telemetria não derruba busca.
 */
import { computeCost } from "@/lib/ai/cost";
import { registrarChamadaDeIa } from "@/lib/ai/usage/registrar-chamada";
import { logger } from "@/lib/logger";
import { createAdminClient } from "@/lib/supabase/admin";

export async function registrarUsoDeEmbedding(uso: {
  organizationId: string;
  purpose: "embedding_indexar" | "embedding_consultar";
  model: string;
  tokens: number;
  latencyMs: number;
  erro?: { message: string } | null;
  /** Indexação que a plataforma faz sozinha: mede o custo e não cobra. */
  semCobranca?: boolean;
}): Promise<void> {
  try {
    const custo = await computeCost({ model: uso.model, embeddingTokens: uso.tokens });
    await registrarChamadaDeIa(createAdminClient(), {
      organization_id: uso.organizationId,
      purpose: uso.purpose,
      model: uso.model,
      input_tokens: uso.tokens,
      output_tokens: 0,
      // 0 do `computeCost` é "não sei o preço", nunca "de graça".
      cost_cents: custo > 0 ? custo : null,
      latency_ms: uso.latencyMs,
      erro: uso.erro ?? null,
      ...(uso.semCobranca ? { coins: 0 } : {}),
    });
  } catch (err) {
    logger.warn("[embedding] não consegui registrar o uso", {
      organization_id: uso.organizationId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
