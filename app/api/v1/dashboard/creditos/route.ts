/** GET /api/v1/dashboard/creditos — os débitos por trás de "Créditos utilizados". manager+, como a aba IA. */
import { exigirVisaoTotal } from "@/lib/permissoes/servidor";
import { type NextRequest } from "next/server";
import { z } from "zod";

import { ok } from "@/lib/api/wrappers";
import type { Credito } from "@/lib/metrics/dashboard";
import { createAdminClient } from "@/lib/supabase/admin";

import { abrirDashboard } from "../_comum";

export const dynamic = "force-dynamic";

/** O PostgREST corta a resposta em mil linhas. */
const PAGINA = 1000;

export async function GET(req: NextRequest): Promise<Response> {
  const d = await abrirDashboard(req, "manager", z.object({}));
  if (!d.ok) return d.response;
  const semVisao = await exigirVisaoTotal(d.orgId, d.user, d.requestId);
  if (semVisao) return semVisao;
  const admin = createAdminClient();
  const ler = (de: number) =>
    admin
      .rpc(
        "fn_dashboard_creditos",
        { ...d.periodo, p_agente: d.filtros.agente, p_canal: d.filtros.canal },
        { count: "exact" },
      )
      .order("em", { ascending: false })
      .range(de, Math.min(de + PAGINA, d.filtros.limite) - 1);

  type Linha = {
    em: string;
    ai_agent_id: string;
    conversation_id: string | null;
    creditos: number;
  };
  const debitos: Linha[] = [];
  let total = 0;
  for (let de = 0; de < d.filtros.limite; de += PAGINA) {
    const { data, error, count } = await ler(de);
    if (error) return d.erro(error.message);
    const pagina = (data ?? []) as Linha[];
    debitos.push(...pagina);
    total = count ?? debitos.length;
    if (pagina.length < PAGINA) break;
  }

  const { data: agentes } = await d.supabase
    .from("ai_agents")
    .select("id, name")
    .eq("organization_id", d.orgId);
  const nome = new Map((agentes ?? []).map((a) => [a.id, a.name]));
  const linhas: Credito[] = debitos.map((c) => ({
    em: c.em,
    conversation_id: c.conversation_id,
    agente_nome: nome.get(c.ai_agent_id) ?? null,
    creditos: Number(c.creditos),
  }));
  return ok({ total, linhas, nomes: {} }, { requestId: d.requestId });
}
