/** GET /api/v1/dashboard/visao-geral — a RLS de `crm_leads` escopa: agent vê o que já vê no funil. */
import { type NextRequest } from "next/server";
import { z } from "zod";

import { ok } from "@/lib/api/wrappers";
import type { VisaoGeralPayload } from "@/lib/metrics/dashboard";

import { abrirDashboard } from "../_comum";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest): Promise<Response> {
  const d = await abrirDashboard(req, "agent", z.object({}));
  if (!d.ok) return d.response;
  const { data, error } = await d.supabase.rpc("fn_dashboard_visao_geral", {
    ...d.periodo,
    ...d.anterior,
    ...d.dono,
    p_pipeline: d.filtros.funil,
    p_source: d.filtros.origem,
    p_moeda: d.filtros.moeda,
  });
  if (error) return d.erro(error.message);
  return ok(
    { ...(data as unknown as VisaoGeralPayload), agora: d.agora },
    { requestId: d.requestId },
  );
}
