import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { z } from "zod";

import { ok, fail } from "@/lib/api/wrappers";
import { requireRole } from "@/lib/auth/require-role";
import { traduzir } from "@/lib/i18n/dicionario";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const consulta = z.object({ dias: z.coerce.number().int().min(1).max(365).default(30) });

interface ResumoBruto {
  por_atendente: { user_id: string | null }[];
  por_agente_ia: { ai_agent_id: string | null }[];
  ultimas: { atendente_user_id: string | null; ai_agent_id: string | null }[];
  [chave: string]: unknown;
}

/**
 * O resultado do NPS no período. A conta é de `fn_nps_resumo` (migration 0760);
 * aqui só se acrescentam os nomes de quem atendeu, que o banco não tem.
 */
export async function GET(req: NextRequest): Promise<Response> {
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "nps" });
  if (!authz.ok) return authz.response;
  const t = (text: string) => traduzir(text, authz.user.idioma);

  const q = consulta.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!q.success) return fail("validation_failed", t("Período inválido."), 422, { requestId });

  const db = createAdminClient();
  const ate = new Date();
  const de = new Date(ate.getTime() - q.data.dias * 86_400_000);
  const { data, error } = await db.rpc("fn_nps_resumo", {
    p_org: authz.org.orgId,
    p_from: de.toISOString(),
    p_to: ate.toISOString(),
  });
  if (error || !data) return fail("internal_error", t("Não foi possível calcular o NPS."), 500, { requestId });
  const resumo = data as ResumoBruto;

  const userIds = [
    ...new Set(
      [...resumo.por_atendente.map((a) => a.user_id), ...resumo.ultimas.map((u) => u.atendente_user_id)].filter(
        (x): x is string => !!x,
      ),
    ),
  ];
  const agentIds = [
    ...new Set(
      [...resumo.por_agente_ia.map((a) => a.ai_agent_id), ...resumo.ultimas.map((u) => u.ai_agent_id)].filter(
        (x): x is string => !!x,
      ),
    ),
  ];
  const [usuarios, agentes] = await Promise.all([
    Promise.all(
      userIds.map(async (id) => {
        const { data: u } = await db.auth.admin.getUserById(id);
        const nome = (u.user?.user_metadata?.full_name as string | undefined) ?? u.user?.email ?? null;
        return [id, nome] as const;
      }),
    ),
    agentIds.length
      ? db.from("ai_agents").select("id, name").eq("organization_id", authz.org.orgId).in("id", agentIds)
      : Promise.resolve({ data: [] as { id: string; name: string }[] }),
  ]);

  return ok(
    {
      ...resumo,
      nomes: {
        usuarios: Object.fromEntries(usuarios),
        agentes: Object.fromEntries((agentes.data ?? []).map((a) => [a.id, a.name])),
      },
    },
    { requestId },
  );
}
