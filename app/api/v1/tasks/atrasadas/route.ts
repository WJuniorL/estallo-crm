/**
 * GET /api/v1/tasks/atrasadas — quantas tarefas ATRASADAS são do usuário logado.
 *
 * Alimenta a sinalização do ícone de Tarefas no menu. É uma contagem (`head`),
 * não a lista: o menu consulta a cada minuto em toda aba aberta, e trazer até 500
 * linhas com o negócio embutido para desenhar um ponto seria desperdício.
 *
 * A régua é a de `estaAtrasada` (`lib/tarefas/tipos.ts`): prazo no passado e
 * ainda aberta (pendente ou em andamento). O escopo é "minhas": responsável é o
 * usuário. Tarefa sem dono ou de colega não acende o ícone de quem não pode
 * agir sobre ela — a lista inteira segue na tela de Tarefas.
 */
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";

import { fail, ok } from "@/lib/api/wrappers";
import { requireRole } from "@/lib/auth/require-role";
import { traduzir } from "@/lib/i18n/dicionario";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest): Promise<Response> {
  const requestId = randomUUID();
  const authz = await requireRole("viewer", { requestId, resource: "crm_tasks" });
  if (!authz.ok) return authz.response;

  const supabase = await createClient();
  // `organization_id` à mão mesmo com RLS: regra da casa, e a org vem do cookie validado.
  const { count, error } = await supabase
    .from("crm_tasks")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", authz.org.orgId)
    .eq("assigned_to", authz.user.id)
    .in("status", ["pending", "in_progress"])
    .lt("due_date", new Date().toISOString());
  if (error) {
    return fail("internal_error", traduzir("Erro ao listar as tarefas.", authz.user.idioma), 500, {
      requestId,
    });
  }
  return ok({ atrasadas: count ?? 0 }, { requestId });
}
