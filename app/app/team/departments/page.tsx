import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { requireAuth, resolveActiveOrg } from "@/lib/auth/server";
import { ROLE_RANK } from "@/lib/auth/types";

import { DepartamentosClient } from "./_client";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Departamentos" };

/** Equipe › Departamentos (spec 23). Só administrador configura; a API também recusa os demais. */
export default async function DepartamentosPage() {
  const user = await requireAuth();
  const org = await resolveActiveOrg(user);
  if (!org || ROLE_RANK[org.role] < ROLE_RANK.admin) redirect("/403");
  return <DepartamentosClient />;
}
