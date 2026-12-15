import { redirect } from "next/navigation";

import { requireAuth, resolveActiveOrg } from "@/lib/auth/server";
import { ROLE_RANK } from "@/lib/auth/types";

/** Campanhas é de gerente para cima, como a API que as serve. Vale para as subpáginas. */
export default async function CampaignsLayout({ children }: { children: React.ReactNode }) {
  const org = await resolveActiveOrg(await requireAuth());
  if (!org || ROLE_RANK[org.role] < ROLE_RANK.manager) redirect("/403");
  return children;
}
