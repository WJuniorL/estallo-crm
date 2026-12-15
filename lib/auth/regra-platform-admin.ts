/**
 * Quem pode agir pela instalação inteira: administrador de plataforma, fora de
 * sessão de suporte, com escopo `full` e, quando exigido, com `aal2`.
 *
 * A regra é separada da `Response` de propósito (#2147, item 1): a mesma
 * conferência serve quem responde JSON e quem responde Server Action.
 */
import { mfaEmDivida, sessionAal } from "@/lib/auth/server";
import type { AuthUser } from "@/lib/auth/types";
import { createClient } from "@/lib/supabase/server";

export type RegraPlatformAdmin =
  | { ok: true; user: AuthUser }
  | { ok: false; codigo: "forbidden" | "upstream_unavailable" | "mfa_required" };

export async function regraPlatformAdmin(user: AuthUser): Promise<RegraPlatformAdmin> {
  if (!user.is_platform_admin || user.support) return { ok: false, codigo: "forbidden" };
  const db = await createClient();
  const { data: platform, error } = await db
    .from("platform_admins")
    .select("scope, mfa_required")
    .eq("user_id", user.id)
    .is("revoked_at", null)
    .maybeSingle();
  if (error) return { ok: false, codigo: "upstream_unavailable" };
  if (!platform || platform.scope !== "full") return { ok: false, codigo: "forbidden" };
  if ((platform.mfa_required && (await sessionAal()) !== "aal2") || (await mfaEmDivida())) {
    return { ok: false, codigo: "mfa_required" };
  }
  return { ok: true, user };
}
