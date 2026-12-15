import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireAuth, resolveActiveOrg } from "@/lib/auth/server";
import { ROLE_RANK } from "@/lib/auth/types";
import { EditorDaAutomacao } from "../_components/EditorDaAutomacao";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Nova automação" };

export default async function NewAutomationPage({ searchParams }: { searchParams: Promise<{ modelo?: string }> }) {
  const user = await requireAuth();
  const activeOrg = await resolveActiveOrg(user);
  if (!activeOrg || ROLE_RANK[activeOrg.role] < ROLE_RANK.manager) redirect("/app/inbox");
  const { modelo } = await searchParams;
  return <EditorDaAutomacao modeloId={modelo ?? null} ruleId={null} />;
}
