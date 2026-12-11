/**
 * Na conversa com o Otis o SERVIDOR recusa gesto de atendimento, mesmo do dono:
 * esconder o botão não basta.
 */
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

const escrita = vi.hoisted(() => vi.fn());

vi.mock("@/lib/impersonate/support", () => ({ requireSupportWrite: async () => null }));
vi.mock("@/lib/auth/require-role", () => ({
  requireRole: async () => ({ ok: true, user: { id: "u1", idioma: "pt-BR" }, org: { orgId: "o1", role: "admin" } }),
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ rpc: escrita }) }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => {
    const consulta = {
      select: () => consulta,
      eq: () => consulta,
      insert: escrita,
      maybeSingle: async () => ({ data: { id: "c1", otis_user_id: "u1" }, error: null }),
    };
    return { from: () => consulta, rpc: escrita };
  },
}));

const ctx = { params: Promise.resolve({ id: "c1" }) };
const pedido = (corpo: unknown) =>
  new NextRequest("http://localhost/x", { method: "POST", body: JSON.stringify(corpo) });

describe("conversa com o Otis recusa atendimento", () => {
  it.each([
    ["nota interna", () => import("@/app/api/v1/conversations/[id]/notes/route"), { body: "oi" }],
    [
      "mensagem agendada",
      () => import("@/app/api/v1/conversations/[id]/scheduled-messages/route"),
      { body: "oi", send_at: new Date(Date.now() + 3_600_000).toISOString() },
    ],
    ["encerrar", () => import("@/app/api/v1/conversations/[id]/close/route"), {}],
    ["pausar a IA", () => import("@/app/api/v1/conversations/[id]/pause-ai/route"), {}],
    ["sugestão de resposta", () => import("@/app/api/v1/conversations/[id]/draft-reply/route"), {}],
  ])("%s: 422 e nada é escrito", async (_nome, rota, corpo) => {
    const { POST } = await rota();
    const res = await POST(pedido(corpo), ctx);
    expect(res?.status).toBe(422);
    expect(escrita).not.toHaveBeenCalled();
  });

  it("devolver ao automático e rascunho de integração: não acham a conversa", async () => {
    const { POST } = await import("@/app/api/v1/conversations/[id]/reactivate-bot/route");
    expect((await POST(pedido({}), ctx))?.status).toBe(404);

    const { criarRascunho } = await import("@/lib/inbox/rascunho-sugerido");
    const { createClient } = await import("@/lib/supabase/server");
    const r = await criarRascunho((await createClient()) as never, {
      organizationId: "o1",
      conversationId: "c1",
      texto: "oi",
      origem: "integracao",
      apiTokenId: null,
    });
    expect(r).toEqual({ ok: false, motivo: "conversa_nao_encontrada" });
    expect(escrita).not.toHaveBeenCalled();
  });
});
