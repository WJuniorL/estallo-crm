import { logger } from "@/lib/logger";
import type { createAdminClient } from "@/lib/supabase/admin";

import { numeroDoAmbiente } from "./knobs";

/** 3× a média diária dos 14 dias anteriores, e ao menos US$ 1,00 em 24 h. */
export const ALERTA_DE_CUSTO_PADRAO = { fator: 3, pisoUsdCents: 100 } as const;

/**
 * Abre no painel da plataforma o aviso das organizações com custo de IA fora do
 * normal (`fn_otis_alertar_custo_anormal`, migration 0736, que não repete o
 * aviso e o fecha quando o consumo volta). Devolve quantos avisos novos.
 */
export async function alertarCustoAnormal(admin: ReturnType<typeof createAdminClient>): Promise<number> {
  const { data, error } = await admin.rpc("fn_otis_alertar_custo_anormal", {
    p_fator: numeroDoAmbiente("OTIS_ALERTA_CUSTO_FATOR", ALERTA_DE_CUSTO_PADRAO.fator),
    p_piso_cents: numeroDoAmbiente("OTIS_ALERTA_CUSTO_PISO_USD_CENTS", ALERTA_DE_CUSTO_PADRAO.pisoUsdCents),
  });
  if (error) {
    logger.warn("otis.alerta_de_custo_falhou", { error: error.message });
    return 0;
  }
  return data ?? 0;
}
