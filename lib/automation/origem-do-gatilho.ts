import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * O webhook ou o formulário que recorta a regra é desta empresa e do tipo certo?
 * Devolve a mensagem da recusa, ou `null` quando pode gravar. Erro de banco sobe.
 */
export async function recusaDaOrigemDoGatilho(
  supabase: SupabaseClient,
  organizationId: string,
  config: Record<string, unknown> | undefined,
): Promise<{ mensagem: string } | null> {
  const origens = [
    { id: config?.webhook_source_id, kind: "lead_capture", mensagem: "A fonte escolhida não pertence a esta empresa." },
    { id: config?.form_id, kind: "form", mensagem: "O formulário escolhido não existe mais. Escolha outro." },
  ];
  for (const { id, kind, mensagem } of origens) {
    if (typeof id !== "string") continue;
    const { data, error } = await supabase
      .from("webhook_sources")
      .select("id")
      .eq("id", id)
      .eq("organization_id", organizationId)
      .eq("kind", kind)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return { mensagem };
  }
  return null;
}
