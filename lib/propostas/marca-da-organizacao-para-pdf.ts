import type { SupabaseClient } from "@supabase/supabase-js";

import { marcaDaOrganizacaoDeSettings } from "@/lib/branding/organizacao";
import { baseDoStorage, urlPublicaDoLogo } from "@/lib/branding/logo";

export interface MarcaDaOrganizacaoParaPdf {
  appName: string | null;
  accentHex: string | null;
  logoUrl: string | null;
}

/**
 * SÓ a organização: a proposta é um documento da empresa, então a Estallo não
 * aparece nela (mesma régua do PDF de LGPD, `lib/lgpd/pdf-renderer.tsx`).
 */
export async function marcaDaOrganizacaoParaPdf(
  db: SupabaseClient,
  organizationId: string,
): Promise<MarcaDaOrganizacaoParaPdf> {
  const { data } = await db.from("organizations").select("settings").eq("id", organizationId).maybeSingle();
  const marca = marcaDaOrganizacaoDeSettings((data as { settings?: unknown } | null)?.settings);
  if (!marca) return { appName: null, accentHex: null, logoUrl: null };
  const hex = (marca.accent_hex ?? "").trim();
  const caminho = (marca.logo_path ?? "").trim();
  const base = baseDoStorage();
  return {
    appName: marca.app_name ?? null,
    accentHex: hex.length > 0 ? hex : null,
    logoUrl: caminho && base ? urlPublicaDoLogo(caminho, base) : null,
  };
}
