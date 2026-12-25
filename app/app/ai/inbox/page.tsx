import { redirect } from "next/navigation";

import { PaginaDeConfiguracao } from "@/components/configuracoes/PaginaDeConfiguracao";
import { requireAuth, resolveActiveOrg } from "@/lib/auth/server";
import { ROLE_RANK } from "@/lib/auth/types";
import { traduzir } from "@/lib/i18n/dicionario";
import { AgentInboxList } from "./_components/AgentInboxList";

export const dynamic = "force-dynamic";

export default async function AgentInboxPage() {
  const user = await requireAuth();
  const activeOrg = await resolveActiveOrg(user);
  if (!activeOrg) redirect("/app");
  if (ROLE_RANK[activeOrg.role] < ROLE_RANK.agent) redirect("/403");
  const canResolve = ROLE_RANK[activeOrg.role] >= ROLE_RANK.agent;
  const idioma = user.idioma;

  return (
    <PaginaDeConfiguracao
      titulo={traduzir("Central de avisos", idioma)}
      descricao={traduzir(
        "O que o assistente precisou escalar para a equipe: conexões caídas, tarefas que falharam, atendimentos passados para pessoas.",
        idioma,
      )}
    >
      <AgentInboxList canResolve={canResolve} />
    </PaginaDeConfiguracao>
  );
}
