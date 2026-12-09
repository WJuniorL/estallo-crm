/**
 * POST /api/v1/contacts/bulk — ações em massa da tela de Contatos.
 *
 * Prende: o pedido é validado; `contar` resolve o filtro e não escreve; apagar
 * passa cada contato pelo handler individual e conta o 409 da agenda como
 * mantido; tag soma ao que o contato já tem (sem duplicar e sem PATCH à toa);
 * a ação em massa sai na auditoria; o suporte só-leitura não escreve.
 */
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api/types";

vi.mock("@/lib/audit", () => ({ audit: vi.fn(async () => undefined) }));
vi.mock("@/lib/impersonate/support", () => ({ requireSupportWrite: vi.fn(async () => null) }));
vi.mock("@/lib/auth/require-role", () => ({ requireRole: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("../_handler", () => ({ deleteContactHandler: vi.fn(), patchContactHandler: vi.fn() }));
vi.mock("@/lib/contacts/em-massa", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  contatosDoFiltro: vi.fn(),
}));

import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { contatosDoFiltro } from "@/lib/contacts/em-massa";
import { createClient } from "@/lib/supabase/server";

import { deleteContactHandler, patchContactHandler } from "../_handler";
import { POST } from "./route";

const ORG = "11111111-1111-4111-8111-111111111111";
const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

let tagsNoBanco: Record<string, string[]>;
let filtrosDoSelect: Array<[string, unknown]>;

function pedido(corpo: unknown) {
  return new NextRequest("http://x/api/v1/contacts/bulk", { method: "POST", body: JSON.stringify(corpo) });
}

beforeEach(() => {
  vi.clearAllMocks();
  tagsNoBanco = { [A]: ["vip"], [B]: [] };
  filtrosDoSelect = [];
  vi.mocked(requireRole).mockResolvedValue({
    ok: true,
    user: { id: "u-1", idioma: "pt-BR" },
    org: { orgId: ORG },
  } as never);
  const c: Record<string, unknown> = {
    from: () => c,
    select: () => c,
    eq: (col: string, v: unknown) => (filtrosDoSelect.push([col, v]), c),
    in: (_col: string, ids: string[]) =>
      Promise.resolve({ data: ids.filter((i) => i in tagsNoBanco).map((id) => ({ id, tags: tagsNoBanco[id] })), error: null }),
  };
  vi.mocked(createClient).mockResolvedValue(c as never);
});

describe("POST /api/v1/contacts/bulk", () => {
  it("recusa pedido sem tag para ação de tag, e alvo sem ids", async () => {
    expect((await POST(pedido({ acao: "adicionar_tags", alvo: { ids: [A] } }))).status).toBe(422);
    expect((await POST(pedido({ acao: "apagar", alvo: { ids: [] } }))).status).toBe(422);
  });

  it("contar resolve o filtro e não escreve nada", async () => {
    vi.mocked(contatosDoFiltro).mockResolvedValue({ contatos: [{ id: A }, { id: B }] as never, truncado: false });
    const res = await POST(pedido({ acao: "contar", alvo: { filtro: { tag: ["vip"] } } }));
    expect(((await res.json()) as { data: { total: number } }).data.total).toBe(2);
    expect(contatosDoFiltro).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ organization_id: ORG }), { tag: ["vip"] });
    expect(deleteContactHandler).not.toHaveBeenCalled();
    expect(audit).not.toHaveBeenCalled();
  });

  it("apagar usa o handler de cada contato e conta o 409 da agenda como mantido", async () => {
    vi.mocked(deleteContactHandler)
      .mockResolvedValueOnce({ id: A })
      .mockRejectedValueOnce(new ApiError(409, "conflict", undefined, "r", "agenda"));
    const res = await POST(pedido({ acao: "apagar", alvo: { ids: [A, B] } }));
    const { data } = (await res.json()) as { data: Record<string, number> };
    expect(data).toMatchObject({ alvo: 2, feitos: 1, bloqueados: 1, falhas: 0 });
    expect(audit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "contact.bulk_action", organizationId: ORG, metadata: expect.objectContaining({ acao: "apagar" }) }),
    );
  });

  it("adicionar tag soma ao que existe, filtra pela organização e não grava quem já tinha", async () => {
    const res = await POST(pedido({ acao: "adicionar_tags", alvo: { ids: [A, B] }, tags: ["VIP"] }));
    const { data } = (await res.json()) as { data: Record<string, number> };
    expect(data).toMatchObject({ feitos: 1, sem_mudanca: 1 });
    expect(filtrosDoSelect).toContainEqual(["organization_id", ORG]);
    expect(patchContactHandler).toHaveBeenCalledTimes(1);
    expect(patchContactHandler).toHaveBeenCalledWith(expect.anything(), expect.anything(), B, { tags: ["vip"] });
  });

  it("remover tag tira só a escolhida", async () => {
    tagsNoBanco[A] = ["vip", "retorno"];
    await POST(pedido({ acao: "remover_tags", alvo: { ids: [A] }, tags: ["vip"] }));
    expect(patchContactHandler).toHaveBeenCalledWith(expect.anything(), expect.anything(), A, { tags: ["retorno"] });
  });

  it("o suporte só-leitura não escreve", async () => {
    vi.mocked(requireSupportWrite).mockResolvedValueOnce(new Response(null, { status: 403 }) as never);
    const res = await POST(pedido({ acao: "apagar", alvo: { ids: [A] } }));
    expect(res.status).toBe(403);
    expect(deleteContactHandler).not.toHaveBeenCalled();
  });
});
