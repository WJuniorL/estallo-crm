// app/api/v1/team/[user_id]/permissions/route.test.ts — departamento e ajustes de uma pessoa (spec 23).
import { beforeEach, describe, expect, it, vi } from "vitest";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const mocks: Record<string, any> = vi.hoisted(() => ({
  requireRole: vi.fn(),
  requireSupportWrite: vi.fn(),
  createClient: vi.fn(),
  audit: vi.fn(),
  avisarItensForaDoAlcance: vi.fn(),
}));

vi.mock("@/lib/auth/require-role", () => ({ requireRole: mocks.requireRole }));
vi.mock("@/lib/impersonate/support", () => ({ requireSupportWrite: mocks.requireSupportWrite }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.createClient }));
vi.mock("@/lib/audit", () => ({ audit: mocks.audit }));
vi.mock("@/lib/i18n/dicionario", () => ({ traduzir: (t: string) => t }));
vi.mock("@/lib/permissoes/api", async (original) => ({
  ...(await original<object>()),
  avisarItensForaDoAlcance: mocks.avisarItensForaDoAlcance,
}));

import { GET, PATCH } from "./route";

const ORG = "22222222-2222-4222-8222-222222222222";
const OUTRA_ORG = "33333333-3333-4333-8333-333333333333";
const CANAL_DA_ORG = "44444444-4444-4444-8444-444444444444";
const CANAL_DE_OUTRA = "55555555-5555-4555-8555-555555555555";
const DEP_ID = "66666666-6666-4666-8666-666666666666";
const DEP_DE_OUTRA = "88888888-8888-4888-8888-888888888888";
const PESSOA = "77777777-7777-4777-8777-777777777777";

type Op = { tabela: string; acao: string; payload?: unknown; filtros: unknown[][] };

function fakeDb(responder: (op: Op) => { data?: unknown; error?: unknown }) {
  const ops: Op[] = [];
  const from = (tabela: string) => {
    const op: Op = { tabela, acao: "select", filtros: [] };
    const fim = () => {
      if (!ops.includes(op)) ops.push(op);
      return Promise.resolve({ data: null, error: null, ...responder(op) });
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const b: any = {
      select: () => b,
      insert: (p: unknown) => ((op.acao = "insert"), (op.payload = p), b),
      update: (p: unknown) => ((op.acao = "update"), (op.payload = p), b),
      delete: () => ((op.acao = "delete"), b),
      single: fim,
      maybeSingle: fim,
      then: (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => fim().then(ok, ko),
    };
    for (const f of ["eq", "in", "is", "not", "order"]) b[f] = (...a: unknown[]) => (op.filtros.push([f, ...a]), b);
    return b;
  };
  return { db: { from }, ops };
}

const filtro = (op: Op, col: string) => op.filtros.find((x) => x[0] === "eq" && x[1] === col)?.[2];

/** Tudo só existe na org da sessão: consulta sem `organization_id = ORG` não acha nada. */
function mundo(papel = "admin") {
  mocks.requireRole.mockImplementation(async () =>
    papel === "admin"
      ? { ok: true, user: { id: "u-admin", idioma: "pt-BR" }, org: { orgId: ORG } }
      : { ok: false, response: new Response(JSON.stringify({ error: { code: "forbidden_role" } }), { status: 403 }) },
  );
  mocks.requireSupportWrite.mockResolvedValue(null);
  mocks.avisarItensForaDoAlcance.mockResolvedValue([]);
  const f = fakeDb((op) => {
    const daOrg = filtro(op, "organization_id") === ORG || (op.tabela === "organizations" && filtro(op, "id") === ORG);
    if (!daOrg) return { data: op.filtros.some((x) => x[0] === "in") ? [] : null };
    if (op.tabela === "user_organizations" && op.acao === "update") return { data: { id: "m1" } };
    if (op.tabela === "user_organizations")
      return { data: { id: "m1", role: "agent", department_id: null, permission_overrides: null } };
    if (op.tabela === "departments") return { data: filtro(op, "id") === DEP_ID ? { id: DEP_ID, name: "Vendas", permissions: {} } : null };
    if (op.tabela === "organizations") return { data: { settings: {} } };
    if (op.tabela === "channel_sessions") {
      const pedidos = (op.filtros.find((x) => x[0] === "in")?.[2] ?? []) as string[];
      return { data: pedidos.filter((id) => id === CANAL_DA_ORG).map((id) => ({ id })) };
    }
    return {};
  });
  mocks.createClient.mockResolvedValue(f.db);
  return f;
}

const ctx = (user_id = PESSOA) => ({ params: Promise.resolve({ user_id }) });
const req = (method: string, body?: unknown) =>
  new Request("http://x/api/v1/team/x/permissions", { method, body: body === undefined ? undefined : JSON.stringify(body) }) as never;
const gravou = (ops: Op[]) => ops.filter((o) => o.acao !== "select");

beforeEach(() => vi.clearAllMocks());

describe("GET", () => {
  it("não-admin recebe 403 e o banco nem é aberto", async () => {
    mundo("manager");
    expect((await GET(req("GET"), ctx())).status).toBe(403);
    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it("devolve efetivo e origem, lendo pela org da sessão", async () => {
    const f = mundo();
    const r = await GET(req("GET"), ctx());
    expect(r.status).toBe(200);
    const j = await r.json();
    expect(j.data).toMatchObject({ membership_id: "m1", role: "agent", department: null });
    expect(j.data).toHaveProperty("effective");
    expect(j.data).toHaveProperty("origin");
    expect(filtro(f.ops.find((o) => o.tabela === "user_organizations")!, "organization_id")).toBe(ORG);
  });
});

describe("PATCH", () => {
  it("não-admin recebe 403 e nada é gravado", async () => {
    mundo("manager");
    expect((await PATCH(req("PATCH", { department_id: DEP_ID }), ctx())).status).toBe(403);
    expect(mocks.createClient).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it("support_readonly bloqueia antes de qualquer leitura", async () => {
    const f = mundo();
    mocks.requireSupportWrite.mockResolvedValue(new Response(null, { status: 403 }));
    expect((await PATCH(req("PATCH", { department_id: DEP_ID }), ctx())).status).toBe(403);
    expect(mocks.requireRole).not.toHaveBeenCalled();
    expect(f.ops).toHaveLength(0);
  });

  it.each([
    ["visibilidade 'meus' em agentes", { overrides: { recursos: { agentes: { visibilidade: "meus" } } } }],
    ["campo extra", { department_id: DEP_ID, role: "admin" }],
    ["organization_id no body", { department_id: DEP_ID, organization_id: OUTRA_ORG }],
    ["department_id não-uuid", { department_id: "vendas" }],
  ])("body inválido (%s) → 422 sem gravar", async (_n, body) => {
    const f = mundo();
    const r = await PATCH(req("PATCH", body), ctx());
    expect(r.status).toBe(422);
    expect((await r.json()).error.code).toBe("validation_error");
    expect(gravou(f.ops)).toHaveLength(0);
  });

  it("canal de outra organização nos ajustes → 422 sem gravar", async () => {
    const f = mundo();
    const r = await PATCH(req("PATCH", { overrides: { canais: [CANAL_DE_OUTRA] } }), ctx());
    expect(r.status).toBe(422);
    expect(gravou(f.ops)).toHaveLength(0);
  });

  it("departamento de outra organização → 422 sem gravar", async () => {
    const f = mundo();
    const r = await PATCH(req("PATCH", { department_id: DEP_DE_OUTRA }), ctx());
    expect(r.status).toBe(422);
    expect(gravou(f.ops)).toHaveLength(0);
  });

  it("sucesso: grava na org da sessão e audita team.permissions_updated", async () => {
    const f = mundo();
    const r = await PATCH(req("PATCH", { department_id: DEP_ID, overrides: { canais: [CANAL_DA_ORG] } }), ctx());
    expect(r.status).toBe(200);
    const up = gravou(f.ops);
    expect(up).toHaveLength(1);
    expect(filtro(up[0]!, "organization_id")).toBe(ORG);
    expect(up[0]!.payload).toEqual({ department_id: DEP_ID, permission_overrides: { canais: [CANAL_DA_ORG] } });
    expect(mocks.audit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "team.permissions_updated", organizationId: ORG, resourceId: "m1", actorUserId: "u-admin" }),
    );
    expect(mocks.avisarItensForaDoAlcance).toHaveBeenCalledWith(ORG, [PESSOA]);
  });

  it("overrides {} grava null (sem ajuste), não liga o recorte", async () => {
    const f = mundo();
    expect((await PATCH(req("PATCH", { overrides: {} }), ctx())).status).toBe(200);
    expect(gravou(f.ops)[0]!.payload).toEqual({ permission_overrides: null });
  });
});
