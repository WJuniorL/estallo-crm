import type { SupabaseClient } from "@supabase/supabase-js";

import { fail } from "@/lib/api/wrappers";

/**
 * O id que veio no corpo aponta para uma linha DESTA empresa?
 *
 * A chave estrangeira simples não responde: ela só confere que a linha EXISTE, de quem quer que seja
 * (a conferência do banco ignora a RLS). Sem isto, um registro daqui nasce apontando para o de outra
 * empresa. Devolve a recusa pronta, ou `null` quando está tudo certo (inclusive id ausente).
 */
export async function recusaReferenciaDeFora(
  db: SupabaseClient,
  organizationId: string,
  referencias: readonly { tabela: string; id: string | null | undefined; mensagem: string }[],
  requestId: string,
): Promise<Response | null> {
  for (const { tabela, id, mensagem } of referencias) {
    if (!id) continue;
    const { data, error } = await db
      .from(tabela)
      .select("id")
      .eq("id", id)
      .eq("organization_id", organizationId)
      .maybeSingle();
    if (error) return fail("internal_error", error.message, 500, { requestId });
    if (!data) return fail("validation_failed", mensagem, 422, { requestId });
  }
  return null;
}
