import type { Metadata } from "next";

import { CentralDeConfiguracoes } from "@/components/shell/CentralDeConfiguracoes";
import { requireAuth, resolveActiveOrg } from "@/lib/auth/server";
import { modulosLigados } from "@/lib/instalacao/modulos";
import { capacidadesDaOrganizacao } from "@/lib/organizacao/capacidades";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Configurações" };

/** A central de Configurações: tudo o que não mora no menu lateral. */
export default async function SettingsPage() {
  const user = await requireAuth();
  const activeOrg = await resolveActiveOrg(user);
  const admin = createAdminClient();

  return (
    <CentralDeConfiguracoes
      isPlatformAdmin={user.is_platform_admin && !user.support}
      role={activeOrg?.role ?? null}
      interfaceSettings={activeOrg?.interface_settings}
      modulosLigados={await modulosLigados(admin)}
      capacidadesLigadas={activeOrg ? await capacidadesDaOrganizacao(admin, activeOrg.orgId) : []}
    />
  );
}
