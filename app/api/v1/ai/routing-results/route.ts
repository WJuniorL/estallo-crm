import { semCusto } from "@/lib/ai/custo-visivel";
import { z } from 'zod';
import type { NextRequest } from 'next/server';
import { fail, ok } from '@/lib/api/wrappers';
import { requireRole } from '@/lib/auth/require-role';
import { roleAtLeast } from '@/lib/auth/types';
import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

/**
 * As decisões reais do roteador, para revisão por pessoa.
 *
 * A tela nasceu comparando duas camadas de decisão; a segunda saiu do produto
 * em 09/12/2026 (migration 0726), e com ela a tabela de observações que esta
 * rota cruzava. As colunas da comparação FICARAM em `jev_router_decisions` —
 * migration aplicada não se edita — e a linha histórica continua respondendo o
 * que respondia; esta rota simplesmente não as projeta mais.
 */
const querySchema = z.object({
  dias: z.coerce.number().int().min(1).max(90).default(30),
  router_id: z.string().uuid().optional(),
  contexto: z.coerce.number().int().min(0).max(16).optional(),
});

const quantil = (n: number[], q: number) => n.length ? n[Math.ceil(q * n.length) - 1] ?? null : null;

export async function GET(req: NextRequest): Promise<Response> {
  const authz = await requireRole('manager', { resource: 'jev_router_decisions' });
  if (!authz.ok) return authz.response;
  const parsed = querySchema.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!parsed.success) return fail('invalid_query', 'Filtros inválidos.', 422, { details: parsed.error.issues });
  const filtro = parsed.data;
  const db = createAdminClient();
  let q = db.from('jev_router_decisions')
    .select('id,router_id,conversation_id,context_message_count,intent_tradicional,intent_final,agent_id_final,agent_id_esperado,revisao,custo_tradicional_cents,custo_incompleto,tempo_total_ms,created_at')
    .eq('organization_id', authz.org.orgId)
    .gte('created_at', new Date(Date.now() - filtro.dias * 86400000).toISOString())
    .order('created_at', { ascending: false }).limit(500);
  if (filtro.router_id) q = q.eq('router_id', filtro.router_id);
  if (filtro.contexto !== undefined) q = q.eq('context_message_count', filtro.contexto);
  const { data, error } = await q;
  if (error) return fail('query_failed', 'Não foi possível carregar o roteamento.', 500);
  const casos = data ?? [];
  const routers = [...new Set(casos.map((l) => l.router_id))];
  const [membros, roteadores] = await Promise.all([
    routers.length ? db.from('ai_router_members').select('router_id,agent_id,intent_name')
      .eq('organization_id', authz.org.orgId).in('router_id', routers) : Promise.resolve({ data: [], error: null }),
    routers.length ? db.from('ai_routers').select('id,name')
      .eq('organization_id', authz.org.orgId).in('id', routers) : Promise.resolve({ data: [], error: null }),
  ]);
  if (membros.error || roteadores.error) return fail('query_failed', 'Não foi possível carregar as medições.', 500);
  const tempos = casos.map((l) => l.tempo_total_ms).sort((a, b) => a - b);
  const custosConhecidos = casos.filter((l) => !l.custo_incompleto);
  return ok({
    casos: casos.map((c) => semCusto(c, authz.user, ["custo_tradicional_cents", "custo_incompleto"])),
    membros: membros.data ?? [],
    roteadores: roteadores.data ?? [],
    pode_revisar: roleAtLeast(authz.org.role, 'admin'),
    resumo: semCusto({
      total: casos.length, limite_amostra: 500, periodo_dias: filtro.dias,
      custo_total_cents: custosConhecidos.reduce((s, l) => s + Number(l.custo_tradicional_cents ?? 0), 0),
      custos_incompletos: casos.length - custosConhecidos.length,
      mediana_ms: quantil(tempos, .5), p95_ms: quantil(tempos, .95),
      revisados: casos.filter((l) => l.revisao !== null).length,
      corretos_revisados: casos.filter((l) => l.revisao === 'correto').length,
    }, authz.user, ['custo_total_cents', 'custos_incompletos']),
  });
}
