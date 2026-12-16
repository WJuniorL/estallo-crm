/** GET /api/v1/dashboard/oportunidades — a lista por trás de cada número da Visão geral. */
import { type NextRequest } from "next/server";
import { z } from "zod";

import { ok } from "@/lib/api/wrappers";
import { type Lista, type Oportunidade, TIPOS_DE_OPORTUNIDADE } from "@/lib/metrics/dashboard";

import { abrirDashboard, nomesDe } from "../_comum";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest): Promise<Response> {
  const d = await abrirDashboard(req, "agent", z.object({ tipo: z.enum(TIPOS_DE_OPORTUNIDADE) }));
  if (!d.ok) return d.response;
  const { data, error } = await d.supabase.rpc("fn_dashboard_oportunidades", {
    ...d.periodo,
    ...d.dono,
    p_tipo: d.filtros.tipo,
    p_chave: d.filtros.chave,
    p_pipeline: d.filtros.funil,
    p_source: d.filtros.origem,
    p_limite: d.filtros.limite,
  });
  if (error) return d.erro(error.message);
  const lista = data as unknown as Omit<Lista<Oportunidade>, "nomes">;
  const nomes = await nomesDe(lista.linhas.map((l) => l.owner_user_id));
  return ok({ ...lista, nomes }, { requestId: d.requestId });
}
