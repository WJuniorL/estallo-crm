import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { requireRole } from '@/lib/auth/require-role';
import { createAdminClient } from '@/lib/supabase/admin';
import { GET } from './route';

vi.mock('@/lib/auth/require-role', () => ({ requireRole: vi.fn() }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }));
const ORG = '22222222-2222-4222-8222-222222222222';
const OUTRA = '33333333-3333-4333-8333-333333333333';
const ROUTER = '77777777-7777-4777-8777-777777777777';

function caso(extra: Record<string, unknown> = {}) {
  return { id: '66666666-6666-4666-8666-666666666666', router_id: ROUTER,
    conversation_id: null, context_message_count: 8,
    intent_tradicional: 'vendas', intent_final: 'vendas',
    agent_id_final: null, agent_id_esperado: null, revisao: null,
    custo_tradicional_cents: .2, custo_incompleto: false, tempo_total_ms: 120,
    created_at: new Date().toISOString(), ...extra };
}

let linhas: ReturnType<typeof caso>[];
let filtros: Array<[string,string,unknown]>;
beforeEach(() => {
  vi.clearAllMocks();
  linhas = []; filtros = [];
  vi.mocked(requireRole).mockResolvedValue({ ok: true, user: { id: 'u', is_platform_admin: true }, org: { orgId: ORG, role: 'admin' } } as never);
  vi.mocked(createAdminClient).mockReturnValue({
    from: (nome: string) => {
      const chain = {
        select: () => chain, order: () => chain, limit: () => chain,
        eq: (c: string, v: unknown) => { filtros.push([nome,c,v]); return chain; },
        gte: (c: string, v: unknown) => { filtros.push([nome,c,v]); return chain; },
        in: (c: string, v: unknown) => { filtros.push([nome,c,v]); return chain; },
        then: (resolve: (v: unknown) => unknown) => resolve({ data: nome === 'jev_router_decisions' ? linhas : [], error: null }),
      };
      return chain;
    },
  } as never);
});

async function pedir(query = '') {
  const res = await GET(new NextRequest(`http://localhost/api/v1/ai/routing-results${query}`));
  return { status: res.status, body: await res.json() };
}

describe('resultados do roteamento', () => {
  it('conta as decisões da organização da sessão, e só dela', async () => {
    linhas = [caso()];
    const { status, body } = await pedir();
    expect(status).toBe(200);
    expect(body.data.resumo).toMatchObject({
      total: 1, periodo_dias: 30, custo_total_cents: .2, custos_incompletos: 0,
      mediana_ms: 120, revisados: 0, corretos_revisados: 0,
    });
    expect(filtros).toContainEqual(['jev_router_decisions', 'organization_id', ORG]);
    expect(filtros).toContainEqual(['ai_routers', 'organization_id', ORG]);
    expect(filtros).not.toContainEqual(['jev_router_decisions', 'organization_id', OUTRA]);
  });

  it('preço ausente não é somado como zero: entra como custo incompleto', async () => {
    linhas = [caso({ custo_incompleto: true, custo_tradicional_cents: null }), caso()];
    const { body } = await pedir();
    expect(body.data.resumo).toMatchObject({ total: 2, custos_incompletos: 1 });
    expect(body.data.resumo.custo_total_cents).toBeCloseTo(.2);
  });

  it('a revisão humana é contada, e o acerto só quando é "correto"', async () => {
    linhas = [caso({ revisao: 'correto' }), caso({ revisao: 'errado' }), caso()];
    const { body } = await pedir();
    expect(body.data.resumo).toMatchObject({ revisados: 2, corretos_revisados: 1 });
    expect(body.data.pode_revisar, 'admin revisa').toBe(true);
  });

  it('os filtros de roteador e de contexto chegam à consulta', async () => {
    linhas = [caso()];
    await pedir(`?router_id=${ROUTER}&contexto=8&dias=7`);
    expect(filtros).toContainEqual(['jev_router_decisions','router_id',ROUTER]);
    expect(filtros).toContainEqual(['jev_router_decisions','context_message_count',8]);
  });

  it('query inválida é recusada antes de consultar o banco', async () => {
    expect((await pedir('?contexto=18')).status).toBe(422);
    expect(createAdminClient).not.toHaveBeenCalled();
  });
});
