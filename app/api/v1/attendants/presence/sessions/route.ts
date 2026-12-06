/**
 * GET /api/v1/attendants/presence/sessions — histórico de sessões de presença.
 *
 * `?user_id=` (padrão: a própria pessoa). Ver o histórico de OUTRA pessoa é de
 * manager+; a RLS de `presence_sessions` (org-wide) é o backstop do banco.
 * Cada sessão: entrou online, saiu (null = em andamento) e o tempo ausente.
 */
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { z } from "zod";

import { ok, fail } from "@/lib/api/wrappers";
import { requireRole } from "@/lib/auth/require-role";
import { roleAtLeast } from "@/lib/auth/types";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const LIMITE = 200;

export async function GET(req: NextRequest): Promise<Response> {
  const requestId = randomUUID();
  const authz = await requireRole("agent", { requestId, resource: "presence_sessions" });
  if (!authz.ok) return authz.response;
  const { user: authUser, org: activeOrg } = authz;

  const pedido = req.nextUrl.searchParams.get("user_id");
  const parsed = z.string().uuid().safeParse(pedido ?? authUser.id);
  if (!parsed.success) return fail("validation_error", "user_id inválido.", 400, { requestId });
  const alvo = parsed.data;
  if (alvo !== authUser.id && !roleAtLeast(activeOrg.role, "manager")) {
    return fail("forbidden_role", "Só um gestor vê o histórico de outra pessoa.", 403, { requestId });
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("presence_sessions")
    .select("id, started_at, ended_at, ended_reason, away_seconds")
    .eq("organization_id", activeOrg.orgId)
    .eq("user_id", alvo)
    .order("started_at", { ascending: false })
    .limit(LIMITE);
  if (error) return fail("internal_error", error.message, 500, { requestId });

  return ok(data ?? [], { requestId });
}
