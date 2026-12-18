// app/api/v1/departments/[id]/route.test.ts — GET/PATCH/DELETE de um departamento (spec 23).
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
// idsForaDaOrganizacao fica REAL (consulta o banco falso); só o aviso, que usa o admin client, é trocado.
vi.mock("@/lib/permissoes/api", async (original) => ({
  ...(await original<object>()),
  avisarItensForaDoAlcance: mocks.avisarItensForaDoAlcance,
}));

import { DELETE, GET, PATCH } from "./route";

const ORG = "22222222-2222-4222-8222-222222222222";
const OUTRA_ORG = "33333333-3333-4333-8333-333333333333";
const CANAL_DA_ORG = "44444444-4444-4444-8444-444444444444";
const CANAL_DE_OUTRA = "55555555-5555-4555-8555-555555555555";
const DEP_ID = "66666666-6666-4666-8666-666666666666";
const MEMBRO = "77777777-7777-4777-8777-777777777777";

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

function mundo({ papel = "admin", membros = [] as string[] } = {}) {
  mocks.requireRole.mockImplementation(async () =>
    papel === "admin"
      ? { ok: true, user: { id: "u-admin", idioma: "pt-BR" }, org: { orgId: ORG } }
      : { ok: false, response: new Response(JSON.stringify({ error: { code: "forbidden_role" } }), { status: 403 }) },
  );
  mocks.requireSupportWrite.mockResolvedValue(null);
  mocks.avisarItensForaDoAlcance.mockResolvedValue([]);
  const f = fakeDb((op) => {
    if (op.tabela === "channel_sessions") {
      const pedidos = (op.filtros.find((x) => x[0] === "in")?.[2] ?? []) as string[];
      return { data: filtro(op, "organization_id") === ORG ? pedidos.filter((id) => id === CANAL_DA_ORG).map((id) => ({ id })) : [] };
    }
    if (op.tabela === "user_organizations") return { data: membros.map((user_id) => ({ user_id })) };
    if (op.tabela === "departments" && op.acao === "select")
      // Só existe na org da sessão: um select sem esse filtro não acha nada.
      return { data: filtro(op, "organization_id") === ORG ? { id: DEP_ID, name: "Vendas", permissions: {}, created_at: "x", updated_at: "x" } : null };
    if (op.tabela === "departments" && op.acao === "update")
      return { data: { id: DEP_ID, name: "Novo", permissions: {}, created_at: "x", updated_at: "y" } };
    return {};
  });
  mocks.createClient.mockResolvedValue(f.db);
  return f;
}

const ctx = (id = DEP_ID) => ({ params: Promise.resolve({ id }) });
const req = (method: string, body?: unknown) =>
  new Request("http://x/api/v1/departments/x", { method, body: body === undefined ? undefined : JSON.stringify(body) }) as never;
const gravou = (ops: Op[]) => ops.filter((o) => o.acao !== "select");

beforeEach(() => vi.clearAllMocks());

describe("papel e suporte", () => {
  it.each([
    ["GET", () => GET(req("GET"), ctx())],
    ["PATCH", () => PATCH(req("PATCH", { name: "X" }), ctx())],
    ["DELETE", () => DELETE(req("DELETE"), ctx())],
  ])("%s: não-admin recebe 403 e o banco nem é aberto", async (_m, chamar) => {
    mundo({ papel: "manager" });
    expect((await chamar()).status).toBe(403);
    expect(mocks.createClient).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it.each([
    ["PATCH", () => PATCH(req("PATCH", { name: "X" }), ctx())],
    ["DELETE", () => DELETE(req("DELETE"), ctx())],
  ])("%s: support_readonly bloqueia antes de qualquer leitura", async (_m, chamar) => {
    const f = mundo();
    mocks.requireSupportWrite.mockResolvedValue(new Response(null, { status: 403 }));
    expect((await chamar()).status).toBe(403);
    expect(mocks.requireRole).not.toHaveBeenCalled();
    expect(f.ops).toHaveLength(0);
  });
});

describe("GET", () => {
  it("id não-uuid → 404 sem consultar", async () => {
    const f = mundo();
    expect((await GET(req("GET"), ctx("nao-e-uuid"))).status).toBe(404);
    expect(f.ops).toHaveLength(0);
  });

  it("devolve o departamento com member_ids, lido pela org da sessão", async () => {
    const f = mundo({ membros: [MEMBRO] });
    const r = await GET(req("GET"), ctx());
    expect(r.status).toBe(200);
    expect((await r.json()).data).toMatchObject({ id: DEP_ID, member_ids: [MEMBRO] });
    for (const op of f.ops) expect(filtro(op, "organization_id")).toBe(ORG);
  });
});

describe("PATCH", () => {
  it.each([
    ["visibilidade 'meus' em agentes", { permissions: { recursos: { agentes: { visibilidade: "meus" } } } }],
    ["campo extra", { name: "X", cor: "azul" }],
    ["organization_id no body", { name: "X", organization_id: OUTRA_ORG }],
  ])("body inválido (%s) → 422 sem gravar", async (_n, body) => {
    const f = mundo();
    const r = await PATCH(req("PATCH", body), ctx());
    expect(r.status).toBe(422);
    expect((await r.json()).error.code).toBe("validation_error");
    expect(gravou(f.ops)).toHaveLength(0);
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it("canal de outra organização → 422 sem gravar", async () => {
    const f = mundo();
    const r = await PATCH(req("PATCH", { permissions: { canais: [CANAL_DE_OUTRA] } }), ctx());
    expect(r.status).toBe(422);
    expect(gravou(f.ops)).toHaveLength(0);
  });

  it("sucesso: atualiza na org da sessão, audita department.updated e avisa os membros", async () => {
    const f = mundo({ membros: [MEMBRO] });
    const r = await PATCH(req("PATCH", { name: "Novo", permissions: { canais: [CANAL_DA_ORG] } }), ctx());
    expect(r.status).toBe(200);
    expect((await r.json()).data).toMatchObject({ id: DEP_ID, itens_fora_do_alcance: [] });
    const up = gravou(f.ops);
    expect(up).toHaveLength(1);
    expect(filtro(up[0]!, "organization_id")).toBe(ORG);
    expect(up[0]!.payload).not.toHaveProperty("organization_id");
    expect(mocks.audit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "department.updated", organizationId: ORG, resourceId: DEP_ID }),
    );
    expect(mocks.avisarItensForaDoAlcance).toHaveBeenCalledWith(ORG, [MEMBRO]);
  });

  it("só o nome: não chama o aviso de itens fora do alcance", async () => {
    mundo({ membros: [MEMBRO] });
    expect((await PATCH(req("PATCH", { name: "Novo" }), ctx())).status).toBe(200);
    expect(mocks.avisarItensForaDoAlcance).not.toHaveBeenCalled();
  });
});

describe("DELETE", () => {
  it("com membros → 409 department_not_empty e nada é apagado", async () => {
    const f = mundo({ membros: [MEMBRO] });
    const r = await DELETE(req("DELETE"), ctx());
    expect(r.status).toBe(409);
    const j = await r.json();
    expect(j.error.code).toBe("department_not_empty");
    expect(gravou(f.ops)).toHaveLength(0);
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it("vazio: apaga na org da sessão e audita department.deleted", async () => {
    const f = mundo();
    const r = await DELETE(req("DELETE"), ctx());
    expect(r.status).toBe(200);
    const del = gravou(f.ops);
    expect(del).toHaveLength(1);
    expect(del[0]!.acao).toBe("delete");
    expect(filtro(del[0]!, "organization_id")).toBe(ORG);
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "department.deleted", resourceId: DEP_ID }));
  });
});
