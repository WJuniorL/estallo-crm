/**
 * PATCH …/channel-sessions/:id/name — o nome que a equipe dá à conexão.
 *
 * Prende: o filtro de organização vem da sessão (nunca do body), vazio volta a
 * `null`, nome longo é recusado, canal de outra organização é 404, e a
 * auditoria sai.
 */
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/audit", () => ({ audit: vi.fn(async () => undefined) }));
vi.mock("@/lib/impersonate/support", () => ({ requireSupportWrite: vi.fn(async () => null) }));
vi.mock("@/lib/auth/require-role", () => ({ requireRole: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));

import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { createAdminClient } from "@/lib/supabase/admin";

import { PATCH } from "./route";

const ORG = "11111111-1111-4111-8111-111111111111";
const CANAL = "22222222-2222-4222-8222-222222222222";

let linhas: Array<{ id: string; organization_id: string; display_name: string | null; archived_at: string | null }>;
let filtros: Array<[string, unknown]>;

function clienteFalso() {
  let payload: Record<string, unknown> = {};
  filtros = [];
  const c: Record<string, unknown> = {
    from: () => c,
    update: (p: Record<string, unknown>) => {
      payload = p;
      return c;
    },
    eq: (col: string, val: unknown) => {
      filtros.push([col, val]);
      return c;
    },
    is: (col: string, val: unknown) => {
      filtros.push([col, val]);
      return c;
    },
    select: () => c,
    maybeSingle: async () => {
      const alvo = linhas.find((l) =>
        filtros.every(([col, v]) => (l as unknown as Record<string, unknown>)[col] === v),
      );
      if (!alvo) return { data: null, error: null };
      Object.assign(alvo, payload);
      return { data: { id: alvo.id, display_name: alvo.display_name }, error: null };
    },
  };
  return c;
}

const req = (body: unknown) =>
  new NextRequest(`http://x/api/v1/channel-sessions/${CANAL}/name`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
const ctx = (id = CANAL) => ({ params: Promise.resolve({ id }) });

beforeEach(() => {
  vi.clearAllMocks();
  linhas = [{ id: CANAL, organization_id: ORG, display_name: null, archived_at: null }];
  vi.mocked(requireRole).mockResolvedValue({
    ok: true,
    user: { id: "99999999-9999-4999-8999-999999999999", idioma: "pt-BR" },
    org: { orgId: ORG, role: "admin" },
  } as Awaited<ReturnType<typeof requireRole>>);
  vi.mocked(createAdminClient).mockImplementation(() => clienteFalso() as never);
});

describe("PATCH /api/v1/channel-sessions/:id/name", () => {
  it("grava o nome aparado, filtrando pela organização da sessão, e audita", async () => {
    const r = await PATCH(req({ display_name: "  Comercial  " }), ctx());
    expect(r.status).toBe(200);
    expect(linhas[0]!.display_name).toBe("Comercial");
    expect(filtros).toContainEqual(["organization_id", ORG]);
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: "channel.renamed", resourceId: CANAL }));
  });

  it("nome vazio volta a null (a tela mostra o número)", async () => {
    linhas[0]!.display_name = "Antigo";
    const r = await PATCH(req({ display_name: "   " }), ctx());
    expect(r.status).toBe(200);
    expect(linhas[0]!.display_name).toBeNull();
  });

  it("recusa nome com mais de 80 caracteres e campo desconhecido", async () => {
    expect((await PATCH(req({ display_name: "x".repeat(81) }), ctx())).status).toBe(422);
    expect((await PATCH(req({ display_name: "ok", organization_id: ORG }), ctx())).status).toBe(422);
  });

  it("canal de outra organização é 404", async () => {
    linhas[0]!.organization_id = "33333333-3333-4333-8333-333333333333";
    const r = await PATCH(req({ display_name: "Comercial" }), ctx());
    expect(r.status).toBe(404);
    expect(audit).not.toHaveBeenCalled();
  });
});
