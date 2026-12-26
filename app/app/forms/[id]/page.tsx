import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { requireAuth, resolveActiveOrg } from "@/lib/auth/server";
import { ROLE_RANK } from "@/lib/auth/types";

import { EditorDoFormulario } from "../_components/EditorDoFormulario";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Formulário" };

/** `/app/forms/new` cria; `/app/forms/<id>` edita. A aba aberta fica em `?aba=`. */
export default async function FormPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, user] = await Promise.all([params, requireAuth()]);
  const org = await resolveActiveOrg(user);
  if (!org || ROLE_RANK[org.role] < ROLE_RANK.manager) redirect("/app/inbox");
  return <EditorDoFormulario id={id === "new" ? null : id} />;
}
