/**
 * GET /api/v1/dashboard/conversas — a lista por trás de cada número das abas IA e Atendimento.
 *
 * As listas da aba IA têm o mesmo portão dos números dela: manager+, pelo servidor e com a
 * organização da sessão. A política de `passagens_de_atendimento` avalia a visibilidade
 * conversa por conversa, e a lista de transferências levava 40 s com 2.400 conversas.
 */
import { exigirVisaoTotal } from "@/lib/permissoes/servidor";
import { type NextRequest } from "next/server";
import { z } from "zod";

import { ok } from "@/lib/api/wrappers";
import {
  type Conversa,
  type Lista,
  TIPOS_DE_CONVERSA,
  type TipoDeConversa,
} from "@/lib/metrics/dashboard";
import { createAdminClient } from "@/lib/supabase/admin";

import { abrirDashboard, nomesDe } from "../_comum";

export const dynamic = "force-dynamic";

const LISTAS_DA_IA = new Set<string>([
  "ia",
  "sem_humano",
  "com_humano",
  "transferidas",
] satisfies TipoDeConversa[]);

export async function GET(req: NextRequest): Promise<Response> {
  const daIa = req.nextUrl.searchParams.getAll("tipo").some((t) => LISTAS_DA_IA.has(t));
  const d = await abrirDashboard(
    req,
    daIa ? "manager" : "agent",
    z.object({ tipo: z.enum(TIPOS_DE_CONVERSA) }),
  );
  if (!d.ok) return d.response;
  if (daIa) {
    const semVisao = await exigirVisaoTotal(d.orgId, d.user, d.requestId);
    if (semVisao) return semVisao;
  }
  const { data, error } = await (daIa ? createAdminClient() : d.supabase).rpc(
    "fn_dashboard_conversas",
    {
      ...d.periodo,
      ...d.dono,
      p_tipo: d.filtros.tipo,
      p_chave: d.filtros.chave,
      p_agente: d.filtros.agente,
      p_canal: d.filtros.canal,
      p_busca: d.filtros.busca,
      p_limite: d.filtros.limite,
      p_sem_automatico: await d.semAutomatico(),
    },
  );
  if (error) return d.erro(error.message);
  const lista = data as unknown as Omit<Lista<Conversa>, "nomes">;
  const nomes = await nomesDe(lista.linhas.map((l) => l.responsavel_user_id));
  return ok({ ...lista, nomes }, { requestId: d.requestId });
}
