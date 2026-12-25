import { redirect } from "next/navigation";

import { PaginaDeConfiguracao } from "@/components/configuracoes/PaginaDeConfiguracao";
import { requireAuth, resolveActiveOrg } from "@/lib/auth/server";
import { ROLE_RANK } from "@/lib/auth/types";
import { traduzir } from "@/lib/i18n/dicionario";
import { createClient } from "@/lib/supabase/server";
import type { RoteiroNaLista } from "@/hooks/roteiros/useRoteiros";
import { ComoUsar } from "./_components/ComoUsar";
import { ListaDeRoteiros } from "./_components/ListaDeRoteiros";

export const dynamic = "force-dynamic";

/**
 * Tela dos roteiros de ATENDIMENTO: perguntas que a IA faz durante a conversa,
 * em ordem, e o que acontece ao concluir. Diferente das automações (que o
 * relógio e os eventos disparam), o roteiro é conduzido pela própria conversa.
 */
export default async function AtendimentoRoteirosPage() {
  const user = await requireAuth();
  const t = (texto: string) => traduzir(texto, user.idioma);
  const activeOrg = await resolveActiveOrg(user);
  if (!activeOrg) redirect("/app");

  const supabase = await createClient();
  const { data } = await supabase
    .from("service_scripts")
    .select("id, name, status, active_version_id, updated_at")
    .eq("organization_id", activeOrg.orgId)
    .order("updated_at", { ascending: false });

  const roteiros = (data ?? []) as unknown as RoteiroNaLista[];
  const canWrite = ROLE_RANK[activeOrg.role] >= ROLE_RANK.manager;

  return (
    <PaginaDeConfiguracao
      titulo={t("Fluxos de atendimento")}
      descricao={t(
        "Perguntas que a IA faz durante a conversa, em ordem, e o que fazer ao concluir — os dados ficam guardados por cliente.",
      )}
    >
      <ComoUsar t={t} />
      <ListaDeRoteiros initialData={roteiros} canWrite={canWrite} />
    </PaginaDeConfiguracao>
  );
}
