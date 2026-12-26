import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PaginaDeConfiguracao } from "@/components/configuracoes/PaginaDeConfiguracao";
import { requireAuth, resolveActiveOrg } from "@/lib/auth/server";
import { ROLE_RANK } from "@/lib/auth/types";
import { traduzir } from "@/lib/i18n/dicionario";
import { WebhooksClient } from "./_components/WebhooksClient";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Webhooks" };

export default async function WebhooksPage() {
  const user = await requireAuth();
  const activeOrg = await resolveActiveOrg(user);
  const canManage = !!activeOrg && ROLE_RANK[activeOrg.role] >= ROLE_RANK.manager;
  if (!canManage) redirect("/app/inbox");
  const idioma = user.idioma;

  return (
    <PaginaDeConfiguracao
      titulo="Webhooks"
      descricao={traduzir(
        "Receba contatos de outras ferramentas (Elementor, n8n, Zapier) por um endereço. Para criar um formulário aqui, use Formulários.",
        idioma,
      )}
    >
      <WebhooksClient />
    </PaginaDeConfiguracao>
  );
}
