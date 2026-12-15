import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const deps = vi.hoisted(() => ({
  role: vi.fn(),
  support: vi.fn(),
  build: vi.fn(),
  admin: vi.fn(),
}));
vi.mock("@/lib/auth/require-role", () => ({ requireRole: deps.role }));
vi.mock("@/lib/impersonate/support", () => ({ requireSupportWrite: deps.support }));
vi.mock("@/lib/automation/engine", () => ({ buildContext: deps.build }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: deps.admin }));

import { POST } from "./route";

const ORG = "11111111-1111-4111-8111-111111111111";
const LEAD = "44444444-4444-4444-8444-444444444444";
const req = (body: unknown) =>
  new NextRequest("http://localhost/api/v1/automation-rules/test", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
const regra = {
  trigger_event: "lead.created",
  conditions: [],
  actions: [{ type: "add_tag", config: { tags: ["novo"] } }],
};

beforeEach(() => {
  vi.clearAllMocks();
  deps.role.mockResolvedValue({ ok: true, user: { id: "u1", idioma: "pt-BR" }, org: { orgId: ORG } });
  deps.support.mockResolvedValue(null);
  deps.admin.mockReturnValue({});
  deps.build.mockResolvedValue({ lead: { id: LEAD, name: "Ana" }, contact: null });
});

describe("POST /automation-rules/test", () => {
  it("hidrata o contexto na organização do papel e devolve o que cada passo faria", async () => {
    const res = await POST(req({ ...regra, lead_id: LEAD }), undefined as never);
    expect(res.status).toBe(200);
    // O evento leva a organização do PAPEL; o lead do corpo só escolhe a linha dentro dela.
    expect(deps.build.mock.calls[0]?.[1]).toMatchObject({ organization_id: ORG, entity_id: LEAD });
    const corpo = await res.json();
    expect(JSON.stringify(corpo)).toContain("add_tag");
  });

  it("dá 404 quando o negócio não é desta empresa", async () => {
    deps.build.mockResolvedValue({ lead: null, contact: null });
    expect((await POST(req({ ...regra, lead_id: LEAD }), undefined as never)).status).toBe(404);
  });

  it("exige negócio OU contato, nunca os dois nem nenhum", async () => {
    expect((await POST(req(regra), undefined as never)).status).toBe(400);
    const dois = { ...regra, lead_id: LEAD, contact_id: LEAD };
    expect((await POST(req(dois), undefined as never)).status).toBe(400);
    expect(deps.build).not.toHaveBeenCalled();
  });

  it("o suporte temporário não passa, e o papel mínimo é gerente", async () => {
    deps.support.mockResolvedValue(new Response(null, { status: 403 }));
    expect((await POST(req({ ...regra, lead_id: LEAD }), undefined as never)).status).toBe(403);
    deps.support.mockResolvedValue(null);
    await POST(req({ ...regra, lead_id: LEAD }), undefined as never);
    expect(deps.role).toHaveBeenCalledWith("manager", expect.any(Object));
  });
});
