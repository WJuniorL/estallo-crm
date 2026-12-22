import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { requireAuth, resolveActiveOrg } from "@/lib/auth/server";
import { ROLE_RANK } from "@/lib/auth/types";
import { traduzir } from "@/lib/i18n/dicionario";

import { NpsClient } from "./_components/NpsClient";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "NPS" };

/**
 * NPS pós-atendimento: o resultado no topo e a configuração embaixo (migration
 * 0760). Gerente ou acima — o motivo que o cliente escreve é texto dele ligado a
 * uma conversa, e as tabelas são só do servidor.
 */
export default async function NpsPage() {
  const user = await requireAuth();
  const org = await resolveActiveOrg(user);
  if (!org || ROLE_RANK[org.role] < ROLE_RANK.manager) redirect("/403");
  const t = (texto: string) => traduzir(texto, user.idioma);

  return (
    <div className="flex h-full flex-col gap-6 p-6">
      <header>
        <h1 className="es-page-title">{t("NPS")}</h1>
        <p className="text-sm text-muted-foreground">
          {t(
            "A nota que os clientes dão ao atendimento e a pesquisa enviada depois que a conversa fecha.",
          )}
        </p>
      </header>
      <NpsClient />
    </div>
  );
}
