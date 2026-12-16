/** GET /api/v1/dashboard/atendimento — a RLS de `conversations` escopa: agent vê o que já vê no inbox. */
import { type NextRequest } from "next/server";
import { z } from "zod";

import { ok } from "@/lib/api/wrappers";
import type { AtendimentoPayload } from "@/lib/metrics/dashboard";

import { abrirDashboard, nomesDe } from "../_comum";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest): Promise<Response> {
  const d = await abrirDashboard(req, "agent", z.object({}));
  if (!d.ok) return d.response;
  const { data, error } = await d.supabase.rpc("fn_dashboard_atendimento", {
    ...d.periodo,
    ...d.anterior,
    ...d.dono,
    p_canal: d.filtros.canal,
    p_sem_automatico: await d.semAutomatico(),
  });
  if (error) return d.erro(error.message);
  const painel = data as unknown as AtendimentoPayload;
  const nomes = await nomesDe(painel.equipe.map((e) => e.user_id));
  return ok({ ...painel, nomes, agora: d.agora }, { requestId: d.requestId });
}
