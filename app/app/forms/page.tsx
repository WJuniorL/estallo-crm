import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { requireAuth, resolveActiveOrg } from "@/lib/auth/server";
import { ROLE_RANK } from "@/lib/auth/types";

import { ListaDeFormularios } from "./_components/ListaDeFormularios";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Formulários" };

export default async function FormsPage() {
  const user = await requireAuth();
  const org = await resolveActiveOrg(user);
  if (!org || ROLE_RANK[org.role] < ROLE_RANK.manager) redirect("/app/inbox");
  return <ListaDeFormularios />;
}
