import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireAuth, resolveActiveOrg } from "@/lib/auth/server";
import { ROLE_RANK } from "@/lib/auth/types";
import { EditorDaAutomacao } from "../_components/EditorDaAutomacao";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Editar automação" };

export default async function EditAutomationPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireAuth();
  const activeOrg = await resolveActiveOrg(user);
  if (!activeOrg || ROLE_RANK[activeOrg.role] < ROLE_RANK.manager) redirect("/app/inbox");
  const { id } = await params;
  return <EditorDaAutomacao ruleId={id} modeloId={null} />;
}
