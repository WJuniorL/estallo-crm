import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireAuth, resolveActiveOrg } from "@/lib/auth/server";
import { ROLE_RANK } from "@/lib/auth/types";
import { traduzir } from "@/lib/i18n/dicionario";
import { AutomationsClient } from "./_components/AutomationsClient";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Automações" };

export default async function AutomationsPage() {
  const user = await requireAuth();
  const activeOrg = await resolveActiveOrg(user);
  const canManage = !!activeOrg && ROLE_RANK[activeOrg.role] >= ROLE_RANK.manager;
  if (!canManage) redirect("/app/inbox");

  return (
    <div className="flex h-full flex-col gap-6 p-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">{traduzir("Automações", user.idioma)}</h1>
        <p className="text-sm text-muted-foreground">
          {traduzir(
            "Regras que agem sozinhas: quando algo acontece, se uma condição valer, o sistema faz — inclusive esperar e continuar depois.",
            user.idioma,
          )}
        </p>
      </header>
      <AutomationsClient />
    </div>
  );
}
