import type { SupabaseClient } from "@supabase/supabase-js";

/** Admins e gerentes ativos — quem recebe o aviso de saldo de Otis Coins. */
export async function gestoresDaOrg(admin: SupabaseClient, orgId: string): Promise<string[]> {
  const { data, error } = await admin
    .from("user_organizations")
    .select("user_id")
    .eq("organization_id", orgId)
    .is("revoked_at", null)
    .in("role", ["admin", "manager"]);
  if (error) throw new Error(`membros ilegíveis (${error.code ?? "sem_codigo"})`);
  return ((data ?? []) as Array<{ user_id: string }>).map((l) => l.user_id);
}
