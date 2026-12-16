import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const deps = vi.hoisted(() => ({
  role: vi.fn(),
  support: vi.fn(),
  audit: vi.fn(),
  admin: vi.fn(),
  leituras: [] as Array<{ data: unknown; error: unknown }>,
  filtros: [] as Array<[string, unknown]>,
  patch: undefined as Record<string, unknown> | undefined,
}));
vi.mock("@/lib/auth/require-role", () => ({ requireRole: deps.role }));
vi.mock("@/lib/impersonate/support", () => ({ requireSupportWrite: deps.support }));
vi.mock("@/lib/audit", () => ({ audit: deps.audit }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: deps.admin }));

import { POST } from "./route";

const ORG = "11111111-1111-4111-8111-111111111111";
const RUN = "33333333-3333-4333-8333-333333333333";

/** Encadeamento do PostgREST: todo método devolve o mesmo objeto; `maybeSingle` consome a fila. */
function cadeia() {
  const c: Record<string, unknown> = {};
  for (const m of ["from", "select", "update"]) {
    c[m] = (arg?: unknown) => {
      if (m === "update") deps.patch = arg as Record<string, unknown>;
      return c;
    };
  }
  c.eq = (col: string, val: unknown) => {
    deps.filtros.push([col, val]);
    return c;
  };
  c.maybeSingle = async () => deps.leituras.shift() ?? { data: null, error: null };
  return c;
}

const req = (body: unknown) =>
  new NextRequest(`http://localhost/api/v1/automation-rules/runs/${RUN}/control`, {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
const ctx = { params: Promise.resolve({ runId: RUN }) };
const viva = (status: string, extra: Record<string, unknown> = {}) => ({
  data: { id: RUN, status, next_eval_at: null, state: {}, rule_id: "r1", ...extra },
  error: null,
});

beforeEach(() => {
  vi.clearAllMocks();
  deps.leituras.length = 0;
  deps.filtros.length = 0;
  deps.patch = undefined;
  deps.role.mockResolvedValue({ ok: true, user: { id: "u1", idioma: "pt-BR" }, org: { orgId: ORG } });
  deps.support.mockResolvedValue(null);
  deps.admin.mockReturnValue(cadeia());
});

describe("POST /automation-rules/runs/[runId]/control", () => {
  it("cancela uma execução que espera, só dentro da organização do papel, e audita", async () => {
    deps.leituras.push(viva("waiting"), { data: { id: RUN, status: "cancelled", next_eval_at: null }, error: null });
    const res = await POST(req({ action: "cancel" }), ctx);
    expect(res.status).toBe(200);
    expect(deps.patch).toMatchObject({ status: "cancelled", cancel_reason: "cancelado_pela_equipe", holds_contact: false });
    // A organização vem do papel; o UPDATE também é condicionado ao estado lido.
    expect(deps.filtros).toContainEqual(["organization_id", ORG]);
    expect(deps.filtros).toContainEqual(["status", "waiting"]);
    expect(deps.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "automation.run_controlled" }));
  });

  it("recusa com 409 quando a execução já terminou — e não escreve nem audita", async () => {
    deps.leituras.push(viva("success"));
    const res = await POST(req({ action: "cancel" }), ctx);
    expect(res.status).toBe(409);
    expect(deps.patch).toBeUndefined();
    expect(deps.audit).not.toHaveBeenCalled();
  });

  it("dá 404 para execução de outra organização (a consulta não a encontra)", async () => {
    deps.leituras.push({ data: null, error: null });
    expect((await POST(req({ action: "pause" }), ctx)).status).toBe(404);
  });

  it("pausar guarda o tempo que faltava, e retomar o devolve", async () => {
    const em1h = new Date(Date.now() + 3_600_000).toISOString();
    deps.leituras.push(viva("waiting_reply", { next_eval_at: em1h }), { data: { id: RUN }, error: null });
    await POST(req({ action: "pause" }), ctx);
    const pausado = (deps.patch?.state as { pausado: { de: string; restante_ms: number } }).pausado;
    expect(deps.patch?.status).toBe("paused");
    expect(pausado.de).toBe("waiting_reply");
    expect(pausado.restante_ms).toBeGreaterThan(3_000_000);

    deps.leituras.push(viva("paused", { state: { pausado } }), { data: { id: RUN }, error: null });
    await POST(req({ action: "resume" }), ctx);
    expect(deps.patch?.status).toBe("waiting_reply");
    expect(deps.patch?.state).toEqual({});
  });

  it("recusa comando fora da lista e minutos absurdos com 400", async () => {
    expect((await POST(req({ action: "apagar" }), ctx)).status).toBe(400);
    expect((await POST(req({ action: "postpone", minutes: 0 }), ctx)).status).toBe(400);
  });

  it("o suporte temporário não escreve", async () => {
    deps.support.mockResolvedValue(new Response(null, { status: 403 }));
    expect((await POST(req({ action: "cancel" }), ctx)).status).toBe(403);
    expect(deps.admin).not.toHaveBeenCalled();
  });
});
