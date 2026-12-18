import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { z } from "zod";

import { requireAuth, resolveActiveOrg } from "@/lib/auth/server";
import { ROLE_RANK } from "@/lib/auth/types";

import { PermissoesDaPessoaClient } from "./_client";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Permissões" };

/** Equipe › pessoa › Permissões (spec 23). Só administrador. */
export default async function PermissoesDaPessoaPage({ params }: { params: Promise<{ userId: string }> }) {
  const { userId } = await params;
  const user = await requireAuth();
  const org = await resolveActiveOrg(user);
  if (!org || ROLE_RANK[org.role] < ROLE_RANK.admin) redirect("/403");
  if (!z.string().uuid().safeParse(userId).success) redirect("/app/team");
  return <PermissoesDaPessoaClient userId={userId} />;
}
