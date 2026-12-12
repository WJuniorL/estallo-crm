import { redirect } from "next/navigation";

import { requireAuth, resolveActiveOrg } from "@/lib/auth/server";
import { ROLE_RANK } from "@/lib/auth/types";
import { listSelectableChannels } from "@/lib/channels/selectable";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { lerTetosDoAgente } from "@/lib/planos/tetos-do-agente";
import { chaveDaPlataforma } from "@/lib/ai/modelo-da-plataforma";
import { fusoUtilizavel } from "@/lib/tempo/fusos";

import { AgentForm } from "../[id]/_components/AgentForm";

export const dynamic = "force-dynamic";

export default async function NewAgentPage() {
  const user = await requireAuth();
  const activeOrg = await resolveActiveOrg(user);
  if (!activeOrg) redirect("/app");
  if (ROLE_RANK[activeOrg.role] < ROLE_RANK.admin) {
    redirect("/403");
  }

  const supabase = await createClient();
  const channelSessions = await listSelectableChannels(supabase, activeOrg.orgId);

  return (
    <div className="flex h-full flex-col gap-6 p-6">
      <AgentForm
        mode="create"
        tetos={await lerTetosDoAgente(createAdminClient(), activeOrg.orgId)}
        iaConfigurada={chaveDaPlataforma() !== null}
        channelSessions={channelSessions}
        organizationTimezone={fusoUtilizavel(activeOrg.timezone)}
      />
    </div>
  );
}
