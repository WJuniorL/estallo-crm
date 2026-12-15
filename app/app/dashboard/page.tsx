import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { requireAuth, resolveActiveOrg } from "@/lib/auth/server";
import { ROLE_RANK } from "@/lib/auth/types";
import { createClient } from "@/lib/supabase/server";

import { Dashboard } from "./_components/Dashboard";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Dashboard" };

/**
 * Dashboard em três abas: Visão geral, Inteligência artificial e Atendimento. As
 * contas são das funções `fn_dashboard_*` (migration 0746), servidas por
 * `/api/v1/dashboard/*`.
 *
 * Funis e agentes são lidos AQUI, com filtro explícito da organização ativa: a
 * policy libera todas as organizações do usuário, e o filtro não pode misturá-las.
 */
export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireAuth();
  const org = await resolveActiveOrg(user);
  if (!org) redirect("/app");
  if (ROLE_RANK[org.role] < ROLE_RANK.agent) redirect("/403");
  const gestor = ROLE_RANK[org.role] >= ROLE_RANK.manager;

  const supabase = await createClient();
  const [funis, agentes, fuso, busca] = await Promise.all([
    supabase
      .from("crm_pipelines")
      .select("id, name")
      .eq("organization_id", org.orgId)
      .eq("is_archived", false)
      .order("position", { ascending: true }),
    gestor
      ? supabase
          .from("ai_agents")
          .select("id, name")
          .eq("organization_id", org.orgId)
          .is("archived_at", null)
          .order("name", { ascending: true })
      : { data: [] },
    supabase.rpc("fn_dashboard_fuso", { p_org: org.orgId }),
    searchParams,
  ]);
  const opcoes = (linhas: { id: string; name: string }[] | null) =>
    (linhas ?? []).map((l) => ({ valor: l.id, rotulo: l.name }));

  return (
    <Dashboard
      fuso={fuso.data ?? "America/Sao_Paulo"}
      funis={opcoes(funis.data)}
      agentes={opcoes(agentes.data)}
      gestor={gestor}
      url={Object.fromEntries(
        Object.entries(busca).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]),
      )}
    />
  );
}
