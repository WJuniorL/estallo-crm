// app/api/v1/departments/route.test.ts — GET/POST de departamentos (spec 23): papel, suporte, Zod, canal de outra org, org da sessão, audit.
import { beforeEach, describe, expect, it, vi } from "vitest";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const mocks: Record<string, any> = vi.hoisted(() => ({
  requireRole: vi.fn(),
  requireSupportWrite: vi.fn(),
  createClient: vi.fn(),
  audit: vi.fn(),
}));

vi.mock("@/lib/auth/require-role", () => ({ requireRole: mocks.requireRole }));
vi.mock("@/lib/impersonate/support", () => ({ requireSupportWrite: mocks.requireSupportWrite }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.createClient }));
vi.mock("@/lib/audit", () => ({ audit: mocks.audit }));
vi.mock("@/lib/i18n/dicionario", () => ({ traduzir: (t: string) => t }));

import { GET, POST } from "./route";

const ORG = "22222222-2222-4222-8222-222222222222";
const OUTRA_ORG = "33333333-3333-4333-8333-333333333333";
const CANAL_DA_ORG = "44444444-4444-4444-8444-444444444444";
const CANAL_DE_OUTRA = "55555555-5555-4555-8555-555555555555";
const DEP_ID = "66666666-6666-4666-8666-666666666666";

type Op = { tabela: string; acao: string; payload?: unknown; filtros: unknown[][] };

/** Supabase falso encadeável: registra cada operação e devolve o que `responder` decidir. */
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

/** Canais da org: só CANAL_DA_ORG existe com organization_id = ORG. */
function mundo(papel: "admin" | "manager" = "admin") {
  mocks.requireRole.mockImplementation(async () =>
    papel === "admin"
      ? { ok: true, user: { id: "u-admin", idioma: "pt-BR" }, org: { orgId: ORG } }
      : { ok: false, response: new Response(JSON.stringify({ error: { code: "forbidden_role" } }), { status: 403 }) },
  );
  mocks.requireSupportWrite.mockResolvedValue(null);
  const f = fakeDb((op) => {
    if (op.tabela === "channel_sessions") {
      const org = op.filtros.find((x) => x[0] === "eq" && x[1] === "organization_id")?.[2];
      const pedidos = (op.filtros.find((x) => x[0] === "in")?.[2] ?? []) as string[];
      return { data: org === ORG ? pedidos.filter((id) => id === CANAL_DA_ORG).map((id) => ({ id })) : [] };
    }
    if (op.tabela === "departments" && op.acao === "insert") {
      const p = op.payload as { name: string; permissions: unknown };
      return { data: { id: DEP_ID, name: p.name, permissions: p.permissions, created_at: "x", updated_at: "x" } };
    }
    if (op.tabela === "departments") return { data: [{ id: DEP_ID, name: "Vendas", permissions: {} }] };
    if (op.tabela === "user_organizations") return { data: [{ department_id: DEP_ID }, { department_id: DEP_ID }] };
    return {};
  });
  mocks.createClient.mockResolvedValue(f.db);
  return f;
}

const post = (body: unknown) =>
  POST(new Request("http://x/api/v1/departments", { method: "POST", body: JSON.stringify(body) }) as never);
const gravou = (ops: Op[]) => ops.filter((o) => o.acao !== "select");

beforeEach(() => vi.clearAllMocks());

describe("GET /api/v1/departments", () => {
  it("não-admin recebe o 403 do requireRole e o banco nem é aberto", async () => {
    mundo("manager");
    const r = await GET();
    expect(r.status).toBe(403);
    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it("lista com members_count e filtra pela org da sessão", async () => {
    const f = mundo();
    const r = await GET();
    expect(r.status).toBe(200);
    const j = await r.json();
    expect(j.data[0]).toMatchObject({ id: DEP_ID, members_count: 2 });
    for (const op of f.ops) expect(op.filtros).toContainEqual(["eq", "organization_id", ORG]);
  });
});

describe("POST /api/v1/departments", () => {
  it("não-admin recebe 403 e nada é gravado", async () => {
    const f = mundo("manager");
    const r = await post({ name: "Vendas", permissions: {} });
    expect(r.status).toBe(403);
    expect(f.ops).toHaveLength(0);
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it("support_readonly bloqueia antes do papel e de qualquer leitura", async () => {
    const f = mundo();
    mocks.requireSupportWrite.mockResolvedValue(new Response(null, { status: 403 }));
    const r = await post({ name: "Vendas", permissions: {} });
    expect(r.status).toBe(403);
    expect(mocks.requireRole).not.toHaveBeenCalled();
    expect(mocks.createClient).not.toHaveBeenCalled();
    expect(f.ops).toHaveLength(0);
  });

  it.each([
    ["visibilidade 'meus' em agentes", { name: "V", permissions: { recursos: { agentes: { visibilidade: "meus" } } } }],
    ["campo extra", { name: "V", permissions: {}, extra: 1 }],
    ["nome vazio", { name: "  ", permissions: {} }],
  ])("body inválido (%s) → 422 validation_error sem gravar", async (_n, body) => {
    const f = mundo();
    const r = await post(body);
    expect(r.status).toBe(422);
    expect((await r.json()).error.code).toBe("validation_error");
    expect(gravou(f.ops)).toHaveLength(0);
  });

  it("organization_id no body é recusado (strict), sem gravar", async () => {
    const f = mundo();
    const r = await post({ name: "V", permissions: {}, organization_id: OUTRA_ORG });
    expect(r.status).toBe(422);
    expect(gravou(f.ops)).toHaveLength(0);
  });

  it("canal de outra organização → 422 e nada é gravado", async () => {
    const f = mundo();
    const r = await post({ name: "V", permissions: { canais: [CANAL_DA_ORG, CANAL_DE_OUTRA] } });
    expect(r.status).toBe(422);
    expect((await r.json()).error.code).toBe("validation_error");
    expect(gravou(f.ops)).toHaveLength(0);
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it("sucesso: grava com a org da sessão e audita department.created", async () => {
    const f = mundo();
    const r = await post({ name: "Vendas", permissions: { canais: [CANAL_DA_ORG] } });
    expect(r.status).toBe(201);
    expect((await r.json()).data).toMatchObject({ id: DEP_ID, members_count: 0 });
    const ins = gravou(f.ops);
    expect(ins).toHaveLength(1);
    expect(ins[0]!.payload).toMatchObject({ organization_id: ORG, name: "Vendas" });
    expect(mocks.audit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "department.created", organizationId: ORG, actorUserId: "u-admin", resourceId: DEP_ID }),
    );
  });

  it("nome repetido (23505) → 409 conflict", async () => {
    mundo();
    const f = fakeDb((op) => (op.acao === "insert" ? { error: { code: "23505" } } : {}));
    mocks.createClient.mockResolvedValue(f.db);
    const r = await post({ name: "Vendas", permissions: {} });
    expect(r.status).toBe(409);
    expect((await r.json()).error.code).toBe("conflict");
    expect(mocks.audit).not.toHaveBeenCalled();
  });
});
