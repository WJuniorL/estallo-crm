import type { SupabaseClient } from "@supabase/supabase-js";

import { acessoDaLinhaDaAssinatura } from "./acesso-da-assinatura";

/** Lê a assinatura da empresa já identificada pelo guard da chamada. */
export async function consultarAcessoDaAssinatura(admin: SupabaseClient, organizationId: string) {
  const { data, error } = await admin
    .from("cobranca_assinaturas")
    .select("estado, trial_ate, vencida_desde, proximo_vencimento")
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (error) throw new Error(`assinatura_ilegivel: ${error.code ?? "sem_codigo"}`);
  return acessoDaLinhaDaAssinatura(data, new Date());
}
