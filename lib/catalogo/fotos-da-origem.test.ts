import { beforeEach, describe, expect, it, vi } from "vitest";

import { fotoPertenceAoProduto } from "./fotos";

const { upload, remove, update, audit, sharp } = vi.hoisted(() => {
  const toBuffer = vi.fn();
  const cadeia = { rotate: () => cadeia, resize: () => cadeia, jpeg: () => cadeia, toBuffer };
  return {
    upload: vi.fn(),
    remove: vi.fn(),
    update: vi.fn(),
    audit: vi.fn(),
    sharp: Object.assign(vi.fn(() => cadeia), { toBuffer }),
  };
});

vi.mock("server-only", () => ({}));
vi.mock("sharp", () => ({ default: sharp }));
vi.mock("@/lib/audit", () => ({ audit }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    storage: { from: () => ({ upload, remove }) },
    from: () => {
      const filtros: unknown[] = [];
      const cadeia = {
        update: (v: unknown) => { filtros.push(v); return cadeia; },
        eq: (...a: unknown[]) => { filtros.push(a); return cadeia; },
        select: () => update(filtros),
      };
      return cadeia;
    },
  }),
}));

import { copiarFotosDaOrigem } from "./fotos-da-origem";

const org = "11111111-1111-4111-8111-111111111111";
const produto = "22222222-2222-4222-8222-222222222222";

describe("fotos copiadas do catálogo externo", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    upload.mockResolvedValue({ error: null });
    update.mockResolvedValue({ data: [{ id: produto }], error: null });
    sharp.toBuffer.mockResolvedValue(Buffer.from("jpeg"));
    vi.stubGlobal("fetch", vi.fn(async () => new Response("webp", { status: 200 })));
  });

  it("converte, grava no caminho que o envio aceita e só preenche produto sem foto", async () => {
    await expect(copiarFotosDaOrigem(org, produto, ["https://loja.exemplo/a.webp"], "r1")).resolves.toBe(1);
    const caminho = upload.mock.calls[0]![0] as string;
    expect(fotoPertenceAoProduto(caminho, org, produto)).toBe(true);
    expect(upload.mock.calls[0]![2]).toMatchObject({ contentType: "image/jpeg" });
    expect(update).toHaveBeenCalledWith([{ fotos: [caminho] }, ["organization_id", org], ["id", produto], ["fotos", "{}"]]);
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: "catalog_product.photo_added", organizationId: org }));
  });

  it("pula endereço interno sem baixar nada", async () => {
    await expect(copiarFotosDaOrigem(org, produto, ["http://127.0.0.1/a.webp"], "r1")).resolves.toBe(0);
    expect(fetch).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it("apaga o arquivo se alguém já pôs foto no produto", async () => {
    update.mockResolvedValue({ data: [], error: null });
    await expect(copiarFotosDaOrigem(org, produto, ["https://loja.exemplo/a.webp"], "r1")).resolves.toBe(0);
    expect(remove).toHaveBeenCalledWith([upload.mock.calls[0]![0]]);
    expect(audit).not.toHaveBeenCalled();
  });
});
