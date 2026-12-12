import { logger } from "@/lib/logger";
import type { createAdminClient } from "@/lib/supabase/admin";

import { coinsBloqueiam } from "./gate";

/**
 * Quem sai de `bloquear` com saldo zero não vê o saldo subir, então o gatilho
 * da 0731 nunca religa. Esta rodada religa. Devolve quantas conversas voltaram.
 *
 * Atravessa organizações de propósito (cron, service role): cada chamada de
 * `fn_otis_retomar` leva a organização lida da própria linha.
 */
export async function liberarSemBloqueio(admin: ReturnType<typeof createAdminClient>): Promise<number> {
  if (coinsBloqueiam()) return 0;
  // ponytail: 1000 conversas por rodada; o resto sai na hora seguinte.
  const { data, error } = await admin
    .from("conversations")
    .select("organization_id")
    .not("coins_silenciada_em", "is", null)
    .limit(1000);
  if (error) {
    logger.warn("otis.liberacao_falhou", { error: error.message });
    return 0;
  }
  let voltaram = 0;
  for (const org of new Set((data ?? []).map((c) => c.organization_id))) {
    const { data: n, error: erro } = await admin.rpc("fn_otis_retomar", { p_org: org });
    if (erro) logger.warn("otis.liberacao_falhou", { organization_id: org, error: erro.message });
    else voltaram += n ?? 0;
  }
  return voltaram;
}
