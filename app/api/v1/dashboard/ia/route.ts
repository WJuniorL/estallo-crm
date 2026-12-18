/**
 * GET /api/v1/dashboard/ia — manager+.
 *
 * `llm_calls` é fechada para `authenticated`, então a função só roda pelo servidor:
 * quem protege é o papel exigido aqui e a organização da sessão em `p_org`.
 */
import { exigirVisaoTotal } from "@/lib/permissoes/servidor";
import { type NextRequest } from "next/server";
import { z } from "zod";

import { ok } from "@/lib/api/wrappers";
import type { IaPayload } from "@/lib/metrics/dashboard";
import { createAdminClient } from "@/lib/supabase/admin";

import { abrirDashboard } from "../_comum";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest): Promise<Response> {
  const d = await abrirDashboard(req, "manager", z.object({}));
  if (!d.ok) return d.response;
  const semVisao = await exigirVisaoTotal(d.orgId, d.user, d.requestId);
  if (semVisao) return semVisao;
  const { data, error } = await createAdminClient().rpc("fn_dashboard_ia", {
    ...d.periodo,
    ...d.anterior,
    p_agente: d.filtros.agente,
    p_canal: d.filtros.canal,
  });
  if (error) return d.erro(error.message);
  return ok({ ...(data as unknown as IaPayload), agora: d.agora }, { requestId: d.requestId });
}
