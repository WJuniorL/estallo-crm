"use server";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { audit } from "@/lib/audit";
import { loadAuthUser, orgAtivaSemPortao } from "@/lib/auth/server";

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const hdrs = await headers();
  const store = await cookies();

  // Presença (0722): sair do CRM é ficar offline. Antes do signOut, enquanto a
  // sessão ainda autoriza; a função confere que a org é do próprio usuário.
  // Falhar aqui nunca impede a saída — a varredura de 5 min fecha o resto.
  const authUser = user ? await loadAuthUser().catch(() => null) : null;
  const orgAtiva = authUser ? (await orgAtivaSemPortao(authUser).catch(() => null))?.orgId : null;
  if (user && orgAtiva) {
    await supabase
      .rpc("fn_presenca_definir", {
        p_org: orgAtiva,
        p_user: user.id,
        p_status: "offline",
        p_reason: "logout",
      })
      .then(
        () => undefined,
        () => undefined,
      );
  }

  await supabase.auth.signOut();

  // Clear active_org cookie too.
  store.delete("active_org");

  if (user) {
    await audit({
      action: "auth.logout",
      actorUserId: user.id,
      requestId: hdrs.get("x-request-id"),
      ip: hdrs.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
      userAgent: hdrs.get("user-agent") ?? null,
    });
  }

  redirect("/login");
}
