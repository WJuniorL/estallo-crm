import type { SupabaseClient } from "@supabase/supabase-js";
import type { Pool } from "pg";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { cotarProdutoExterno } from "./cotar-produto-externo";
import type { McpContext } from "@/lib/mcp/types";
import { formatCentsBRL } from "@/lib/money";

const { abrirAcesso, consultar, guardServiceEffect, copiarFotosDaOrigem } = vi.hoisted(() => ({
  abrirAcesso: vi.fn(),
  consultar: vi.fn(),
  guardServiceEffect: vi.fn(),
  copiarFotosDaOrigem: vi.fn(),
}));

vi.mock("@/lib/external-db/acesso", () => ({ abrirAcesso }));
vi.mock("@/lib/external-db/conexao", () => ({ consultar }));
vi.mock("@/lib/atendimento/fronteira-server", () => ({ guardServiceEffect }));
vi.mock("@/lib/catalogo/fotos-da-origem", () => ({ copiarFotosDaOrigem }));

const org = "organizacao-elvis";
const outraOrg = "outra-organizacao";
const contato = "cliente-do-turno";
const lead = "card-do-cliente";
const sku = "IMACM424-512R16-AZ";

type Opcao = {
  produto?: boolean;
  leadDoTurno?: boolean;
  precoLocal?: string;
  pedidoAnterior?: string;
  falhaAoVincular?: boolean;
  /** O INSERT do catálogo não devolve linha (código já ocupado). */
  conflitoNoCadastro?: boolean;
};

function preparar(opcao: Opcao = {}) {
  const dados = {
    eq: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue({ data: [{ id: "catalogo-da-loja" }], error: null }),
  };
  const supabase = { from: vi.fn().mockReturnValue({ select: vi.fn().mockReturnValue(dados) }) };
  const query = vi.fn(async (sql: string, _args?: unknown[]) => {
    if (sql.includes("from crm_leads")) return { rows: opcao.leadDoTurno === false ? [] : [{ id: lead }] };
    if (sql.includes("insert into catalog_products")) {
      return { rows: opcao.conflitoNoCadastro ? [] : [
        { id: "produto-novo", codigo: sku, nome: "Iphone 17 Pro 256GB Azul", preco_cents: "1989900", moeda: "BRL" },
      ] };
    }
    if (sql.includes("from catalog_products")) {
      return { rows: opcao.produto === false ? [] : [
        { id: "produto-crm", codigo: sku, nome: "iMac M4 Azul 512 GB", preco_cents: opcao.precoLocal ?? "1989900", moeda: "BRL" },
      ] };
    }
    if (sql.startsWith("delete from crm_lead_products")) return { rows: [{ id: "item-antigo", nome: "Antigo" }] };
    if (sql.includes("from crm_lead_products i")) return { rows: [{ sku, nome: "Novo", quantidade: 1 }] };
    if (sql.includes("from crm_lead_products")) {
      return { rows: opcao.pedidoAnterior === undefined ? [] : [
        { id: "item-ja-existente", quantidade: 1, preco_unitario_cents: opcao.pedidoAnterior },
      ] };
    }
    if (sql.includes("insert into crm_lead_products")) {
      if (opcao.falhaAoVincular) throw new Error("falha de escrita");
      return { rows: [{ id: "item-crm" }] };
    }
    return { rows: [] };
  });
  const release = vi.fn();
  const db = { connect: vi.fn().mockResolvedValue({ query, release }) };
  const ctx: McpContext = {
    requestId: "turno-1",
    organizationId: org,
    contatoDoTurno: contato,
    apiTokenId: "token",
    role: "ai_operator",
    actor: { type: "ai_agent", id: "eva", agent_id: "eva", role: "ai_operator" },
    supabase: supabase as unknown as SupabaseClient,
    cotacaoExterna: { db: db as unknown as Pool, funis: ["funil-da-eva"] },
  };
  return { db, query, ctx, dados, release };
}

function mutacoes(query: ReturnType<typeof preparar>["query"]) {
  return query.mock.calls.filter(([sql]) => /^(update|insert|delete) /.test(sql));
}

describe("cotação e vínculo pelo SKU do catálogo externo", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    guardServiceEffect.mockResolvedValue(undefined);
    abrirAcesso.mockResolvedValue({ ok: true, conexao: { chaveDoCliente: null }, pool: "pool-externo" });
    consultar.mockResolvedValue({ rows: [{ id: "variante-512", sku, preco: "19.899,00", estoque: "4" }] });
    copiarFotosDaOrigem.mockResolvedValue(1);
  });

  it("cotação com preço igual não altera o catálogo nem inclui produto sem pedido", async () => {
    const { ctx, query, dados } = preparar();
    await expect(cotarProdutoExterno({ sku }, ctx)).resolves.toMatchObject({
      permitido: true, codigo: sku, preco_cents: 1_989_900, estoque: 4, atualizou_preco: false, item: null,
    });
    expect(mutacoes(query)).toEqual([]);
    expect(dados.eq).toHaveBeenCalledWith("organization_id", org);
    expect(abrirAcesso).toHaveBeenCalledWith(ctx.supabase, org, "catalogo-da-loja");
    expect(consultar).toHaveBeenCalledWith("pool-externo", expect.stringContaining("lower($1)"), [sku]);
  });

  it("atualiza apenas o preço e grava o item e a auditoria com o valor da origem", async () => {
    const { ctx, query } = preparar({ precoLocal: "1589900" });
    await expect(cotarProdutoExterno({ sku, lead_id: lead, quantidade: 2 }, ctx)).resolves.toMatchObject({
      permitido: true, atualizou_preco: true, item: { status: "vinculado", id: "item-crm" },
    });
    expect(query).toHaveBeenCalledWith(expect.stringContaining("pipeline_id = any"), [org, lead, contato, ["funil-da-eva"]]);
    expect(query).toHaveBeenCalledWith(expect.stringContaining("update catalog_products set preco_cents"), [org, "produto-crm", 1_989_900]);
    expect(query).toHaveBeenCalledWith(expect.stringContaining("insert into crm_lead_products"),
      [org, lead, "produto-crm", "iMac M4 Azul 512 GB", 2, 1_989_900]);
    const auditoria = mutacoes(query).find(([sql, args]) => sql.includes("api_audit_log") && args?.[2] === "catalog_product.updated");
    expect(auditoria?.[1]?.[6]).toMatchObject({
      preco_anterior_cents: 1_589_900, preco_novo_cents: 1_989_900,
      origem: "catalogo_externo", conexao_id: "catalogo-da-loja",
    });
    expect(query.mock.lastCall).toEqual(["commit"]);
  });

  it("cadastra a variante que ainda não está no CRM, vincula ao negócio e copia as fotos depois do commit", async () => {
    consultar.mockResolvedValue({ rows: [{
      id: "variante-azul", sku: "IPH17P256-AZ", preco: "7.999,00", estoque: null,
      modelo: "Iphone 17 Pro", categoria: "iphone", armazenamento: "256GB", memoria: null,
      tamanho: null, cor: "Azul", estado: "Novo", imagens: ["https://loja.exemplo/azul.webp", 7],
    }] });
    const { ctx, query } = preparar({ produto: false });
    await expect(cotarProdutoExterno({ sku: "iph17p256-az", lead_id: lead }, ctx)).resolves.toMatchObject({
      permitido: true, atualizou_preco: false, item: { status: "vinculado", id: "item-crm" },
    });
    expect(consultar).toHaveBeenCalledWith("pool-externo", expect.any(String), ["iph17p256-az"]);
    // O código gravado é o da ORIGEM, não a grafia que o modelo mandou.
    expect(query).toHaveBeenCalledWith(expect.stringContaining("insert into catalog_products"),
      [org, "IPH17P256-AZ", "Iphone 17 Pro 256GB Azul", "iphone", 799_900]);
    const criado = mutacoes(query).find(([sql, args]) => sql.includes("api_audit_log") && args?.[2] === "catalog_product.created");
    expect(criado?.[1]?.[4]).toBe("produto-novo");
    expect(mutacoes(query).some(([sql]) => sql.includes("update catalog_products"))).toBe(false);
    expect(query).toHaveBeenCalledWith(expect.stringContaining("insert into crm_lead_products"),
      [org, lead, "produto-novo", "Iphone 17 Pro 256GB Azul", 1, 799_900]);
    expect(copiarFotosDaOrigem).toHaveBeenCalledWith(org, "produto-novo", ["https://loja.exemplo/azul.webp"], "turno-1");
    expect(copiarFotosDaOrigem.mock.invocationCallOrder[0]!)
      .toBeGreaterThan(query.mock.invocationCallOrder[query.mock.calls.findIndex(([sql]) => sql === "commit")]!);
  });

  it("não reativa produto desativado com o mesmo código", async () => {
    const { ctx, query } = preparar({ produto: false, conflitoNoCadastro: true });
    await expect(cotarProdutoExterno({ sku }, ctx)).resolves.toMatchObject({
      permitido: false, motivo: "produto_desativado",
    });
    expect(query.mock.lastCall).toEqual(["rollback"]);
    expect(copiarFotosDaOrigem).not.toHaveBeenCalled();
  });

  it("falha ao copiar foto não desfaz a cotação confirmada", async () => {
    consultar.mockResolvedValue({ rows: [{ id: "v", sku, preco: "19.899,00", estoque: null, imagens: ["https://x/y.webp"] }] });
    copiarFotosDaOrigem.mockRejectedValue(new Error("storage fora"));
    const { ctx } = preparar({ produto: false });
    await expect(cotarProdutoExterno({ sku }, ctx)).resolves.toMatchObject({ permitido: true });
  });

  it("produto que já existe não copia foto", async () => {
    const { ctx } = preparar();
    await cotarProdutoExterno({ sku }, ctx);
    expect(copiarFotosDaOrigem).not.toHaveBeenCalled();
  });

  it.each([
    { caso: "ausente", variantes: [] },
    { caso: "duplicada", variantes: [
      { id: "v1", sku, preco: "19.899,00", estoque: "4" },
      { id: "v2", sku, preco: "19.800,00", estoque: "1" },
    ] },
  ])("recusa fonte com variante $caso", async ({ variantes }) => {
    consultar.mockResolvedValue({ rows: variantes });
    const { ctx, query } = preparar({ precoLocal: "1589900" });
    await expect(cotarProdutoExterno({ sku }, ctx)).resolves.toMatchObject({
      permitido: false, motivo: "sku_externo_ausente_ou_ambiguo",
    });
    expect(mutacoes(query)).toEqual([]);
  });

  it.each([
    { precoLocal: "1589900", atualizou: true },
    { precoLocal: "1989900", atualizou: false },
  ])("preserva a cotação anterior com catálogo a $precoLocal centavos", async ({ precoLocal, atualizou }) => {
    const { ctx, query } = preparar({ precoLocal, pedidoAnterior: "1589900" });
    const resultado = await cotarProdutoExterno({ sku, lead_id: lead }, ctx);
    expect(resultado).toMatchObject({
      permitido: true,
      atualizou_preco: atualizou,
      preco_catalogo_cents: 1_989_900,
      item: {
        status: "revisao_necessaria",
        id: "item-ja-existente",
        quantidade: 1,
        preco_unitario: formatCentsBRL(1_589_900),
      },
    });
    expect(resultado).not.toHaveProperty("preco");
    expect(resultado).not.toHaveProperty("preco_cents");
    expect(mutacoes(query).some(([sql]) => sql.includes("crm_lead_products"))).toBe(false);
  });

  it("repetir o vínculo do mesmo SKU e quantidade reutiliza o item", async () => {
    const { ctx, query } = preparar({ pedidoAnterior: "1989900" });
    await expect(cotarProdutoExterno({ sku, lead_id: lead }, ctx)).resolves.toMatchObject({
      permitido: true, item: { status: "ja_vinculado", id: "item-ja-existente" },
    });
    expect(mutacoes(query)).toEqual([]);
  });

  it("distingue estoque desconhecido de zero e conserva o preço em reais", async () => {
    const { ctx, query } = preparar();
    consultar.mockResolvedValueOnce({ rows: [{ id: "v1", sku, preco: "19.899,00", estoque: null }] });
    await expect(cotarProdutoExterno({ sku }, ctx)).resolves.toMatchObject({ estoque: null, preco_cents: 1_989_900 });
    consultar.mockResolvedValueOnce({ rows: [{ id: "v1", sku, preco: "19.899,00", estoque: "0" }] });
    await expect(cotarProdutoExterno({ sku, lead_id: lead }, ctx)).resolves.toMatchObject({
      estoque: 0, item: { status: "estoque_insuficiente", id: null },
    });
    expect(mutacoes(query)).toEqual([]);
  });

  it("recusa outro card mesmo que o SKU e o preço sejam válidos", async () => {
    const { ctx, query } = preparar({ leadDoTurno: false });
    await expect(cotarProdutoExterno({ sku, lead_id: lead }, { ...ctx, organizationId: outraOrg }))
      .resolves.toMatchObject({ permitido: false, motivo: "negocio_indisponivel" });
    expect(query).toHaveBeenCalledWith(expect.stringContaining("contact_id = $3"),
      [outraOrg, lead, contato, ["funil-da-eva"]]);
    expect(mutacoes(query)).toEqual([]);
  });

  it("reverte o preço e o audit se o vínculo falha", async () => {
    const { ctx, query } = preparar({ precoLocal: "1589900", falhaAoVincular: true });
    await expect(cotarProdutoExterno({ sku, lead_id: lead }, ctx)).rejects.toThrow("cotacao_externa_indisponivel");
    expect(query.mock.lastCall).toEqual(["rollback"]);
    expect(query).not.toHaveBeenCalledWith("commit");
  });

  it("troca: o produto antigo sai do negócio quando o novo entra", async () => {
    const { ctx, query } = preparar();
    await expect(cotarProdutoExterno({ sku, lead_id: lead, substitui_sku: "SKU-Antigo" }, ctx)).resolves.toMatchObject({
      item: { status: "vinculado" }, substituido: true, itens_do_negocio: [{ sku }],
    });
    expect(query).toHaveBeenCalledWith(expect.stringContaining("delete from crm_lead_products"), [org, lead, "sku-antigo"]);
    expect(mutacoes(query).some(([s, args]) => s.includes("api_audit_log") && args?.[2] === "lead_product.removed")).toBe(true);
    expect(query.mock.lastCall).toEqual(["commit"]);
  });

  it("acréscimo (sem substitui_sku) e troca sem estoque do novo não tiram nada", async () => {
    const acrescimo = preparar();
    await cotarProdutoExterno({ sku, lead_id: lead }, acrescimo.ctx);
    consultar.mockResolvedValue({ rows: [{ id: "v1", sku, preco: "19.899,00", estoque: "0" }] });
    const semEstoque = preparar();
    await expect(cotarProdutoExterno({ sku, lead_id: lead, substitui_sku: "antigo" }, semEstoque.ctx))
      .resolves.toMatchObject({ substituido: false });
    for (const { query } of [acrescimo, semEstoque]) {
      expect(query.mock.calls.some(([s]) => s.startsWith("delete"))).toBe(false);
    }
  });

  it("recusa execução fora de um turno autorizado", async () => {
    const { ctx, db } = preparar();
    delete ctx.cotacaoExterna;
    await expect(cotarProdutoExterno({ sku }, ctx)).resolves.toMatchObject({
      permitido: false, motivo: "fora_do_atendimento",
    });
    expect(db.connect).not.toHaveBeenCalled();
    expect(abrirAcesso).not.toHaveBeenCalled();
  });
});
