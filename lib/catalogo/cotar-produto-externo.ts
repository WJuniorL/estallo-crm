import type { Pool, PoolClient } from "pg";

import { guardServiceEffect } from "@/lib/atendimento/fronteira-server";
import { abrirAcesso } from "@/lib/external-db/acesso";
import { consultar } from "@/lib/external-db/conexao";
import { buildLeadActivityRow } from "@/lib/leads/activity-emitter";
import type { McpContext } from "@/lib/mcp/types";
import { formatCentsBRL } from "@/lib/money";
import { precoParaCentavos } from "@/lib/schemas/produtos";

export interface ContextoCotacaoExterna {
  db: Pool;
  funis: readonly string[];
}

interface Entrada {
  sku: string;
  lead_id?: string;
  quantidade?: number;
}

type Produto = { id: string; codigo: string; nome: string; preco_cents: string; moeda: string };
type Item = { id: string; quantidade: number; preco_unitario_cents: string };
type Variante = { id: string | null; preco: string | null; estoque: string | null };

function recusa(motivo: string, mensagem: string) {
  return { permitido: false as const, motivo, mensagem };
}

export async function cotarProdutoExterno(input: Entrada, ctx: McpContext) {
  const autorizacao = ctx.cotacaoExterna;
  const contato = ctx.contatoDoTurno;
  if (!autorizacao || !contato || ctx.actor.type !== "ai_agent") {
    return recusa("fora_do_atendimento", "A cotação só pode ser executada no atendimento da conversa.");
  }

  const org = ctx.organizationId;
  // A origem é a conexão cadastrada pela organização. O modelo não escolhe
  // servidor, tabela ou preço. Com mais de uma conexão de catálogo, peça revisão.
  const { data: conexoes, error } = await ctx.supabase
    .from("external_db_connections")
    .select("id")
    .eq("organization_id", org)
    .eq("enabled", true)
    .is("customer_key_column", null)
    .limit(2);
  if (error || conexoes?.length !== 1) {
    return recusa("catalogo_sem_origem_unica", "A equipe precisa conferir a conexão de catálogo cadastrada no CRM.");
  }
  const conexaoId = conexoes[0]!.id as string;
  const acesso = await abrirAcesso(ctx.supabase, org, conexaoId);
  if (!acesso.ok || acesso.conexao.chaveDoCliente !== null) {
    return recusa("catalogo_indisponivel", "A equipe precisa conferir o acesso ao catálogo antes de cotar.");
  }

  const db = await autorizacao.db.connect();
  let descartarCliente = false;
  let confirmando = false;
  try {
    await db.query("begin");
    await db.query("set local lock_timeout = '5s'");
    await db.query("set local idle_in_transaction_session_timeout = '25s'");
    const resultado = await cotarERegistrar(db, acesso.pool, input, {
      org,
      contato,
      funis: autorizacao.funis,
      conexaoId,
      requestId: ctx.requestId,
      actor: ctx.actor,
    });
    confirmando = resultado.permitido;
    await db.query(confirmando ? "commit" : "rollback");
    return resultado;
  } catch (erro) {
    descartarCliente = await db.query("rollback").then(() => false, () => true);
    if (descartarCliente || confirmando) {
      throw new Error("cotacao_externa_desfecho_incerto", { cause: erro });
    }
    throw new Error("cotacao_externa_indisponivel", { cause: erro });
  } finally {
    db.release(descartarCliente);
  }
}

interface ContextoDaOperacao {
  org: string;
  contato: string;
  funis: readonly string[];
  conexaoId: string;
  requestId: string;
  actor: Extract<McpContext["actor"], { type: "ai_agent" }>;
}

async function cotarERegistrar(db: PoolClient, externo: Pool, input: Entrada, ctx: ContextoDaOperacao) {
  const { org, contato, funis } = ctx;
  const leadId = input.lead_id;
  const quantidade = input.quantidade ?? 1;
  if (leadId) {
    const lead = await db.query(
      `select id from crm_leads
        where organization_id = $1 and id = $2 and contact_id = $3
          and status = 'open' and pipeline_id = any($4::uuid[])
        for update`,
      [org, leadId, contato, funis],
    );
    if (!lead.rows.length) {
      return recusa("negocio_indisponivel", "Use um negócio aberto deste atendimento em um funil autorizado.");
    }
  }

  // Segura a variante antes de consultar a fonte. Duas cotações concorrentes
  // não podem aplicar respostas do catálogo fora de ordem.
  const { rows: produtos } = await db.query<Produto>(
    `select id, codigo, nome, preco_cents::text, moeda from catalog_products
      where organization_id = $1 and lower(codigo) = lower($2) and ativo
      limit 2 for update`,
    [org, input.sku],
  );
  const produto = produtos[0];
  if (produtos.length !== 1 || !produto) {
    return recusa("sku_sem_correspondencia", "A equipe precisa conferir o SKU no catálogo do CRM antes de cotar.");
  }
  if (produto.moeda !== "BRL") {
    return recusa("moeda_incompativel", "A equipe precisa conferir a moeda do produto antes de cotar.");
  }

  const { rows: variantes } = await consultar<Variante>(
    externo,
    `select variante->>'variante_id' as id, variante->>'preco' as preco,
            variante->>'variante_estoque' as estoque
       from public.product_catalog_ia
       cross join lateral jsonb_array_elements(variantes_disponiveis) as variant(variante)
      where lower(btrim(variante->>'sku')) = lower($1)
      limit 2`,
    [produto.codigo],
  );
  const variante = variantes[0];
  if (variantes.length !== 1 || !variante?.id?.trim()) {
    return recusa("sku_externo_ausente_ou_ambiguo", "A equipe precisa confirmar a variante exata no catálogo de origem.");
  }
  // O catálogo usa valores em reais. Aceita o formato comercial brasileiro e
  // números decimais simples, com até duas casas, sem arredondar texto ambíguo.
  const textoPreco = variante.preco?.trim() ?? "";
  const preco = /^(?:R\$\s*)?(?:\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)$/.test(textoPreco)
    ? precoParaCentavos(textoPreco)
    : null;
  if (preco === null || !Number.isSafeInteger(preco) || preco <= 0) {
    return recusa("preco_sem_confirmacao", "A equipe precisa confirmar o preço atual antes de cotar.");
  }
  const estoque = variante.estoque === null ? null : Number(variante.estoque);
  if (estoque !== null && (!/^\d+$/.test(variante.estoque ?? "") || !Number.isSafeInteger(estoque))) {
    return recusa("estoque_invalido", "A equipe precisa conferir a quantidade disponível no catálogo.");
  }

  const itens = leadId
    ? (await db.query<Item>(
      `select id, quantidade, preco_unitario_cents::text from crm_lead_products
        where organization_id = $1 and lead_id = $2 and product_id = $3
        limit 2 for update`,
      [org, leadId, produto.id],
    )).rows
    : [];
  const itemAnterior = itens[0];
  // O registro existente é o retrato de uma cotação anterior. A ferramenta
  // nunca duplica a linha, nem altera quantidade ou valor sem revisão humana.
  const itemPrecisaRevisao = itens.length > 1 ||
    (itemAnterior !== undefined && (
      itemAnterior.quantidade !== quantidade || Number(itemAnterior.preco_unitario_cents) !== preco
    ));
  const semEstoqueParaItem = estoque !== null && estoque < quantidade;
  const precoAnterior = Number(produto.preco_cents);
  const atualizouPreco = precoAnterior !== preco;

  // A leitura pode ter demorado. Confira a autorização do turno na fronteira
  // do primeiro efeito, além da checagem já feita pelo runtime MCP.
  await guardServiceEffect(db);
  if (atualizouPreco) {
    await db.query(
      "update catalog_products set preco_cents = $3 where organization_id = $1 and id = $2",
      [org, produto.id, preco],
    );
    await auditar(db, ctx, "catalog_product.updated", "catalog_products", produto.id, {
      codigo: produto.codigo,
      variante_id: variante.id,
      preco_anterior_cents: precoAnterior,
      preco_novo_cents: preco,
    });
  }

  let itemId = itemAnterior?.id ?? null;
  if (leadId && !itemId && !itemPrecisaRevisao && !semEstoqueParaItem) {
    const item = await db.query<{ id: string }>(
      `insert into crm_lead_products
       (organization_id, lead_id, product_id, nome, quantidade, preco_unitario_cents)
       values ($1, $2, $3, $4, $5, $6) returning id`,
      [org, leadId, produto.id, produto.nome, quantidade, preco],
    );
    itemId = item.rows[0]!.id;
    await auditar(db, ctx, "lead_product.added", "crm_lead_products", itemId, {
      lead_id: leadId,
      product_id: produto.id,
      codigo: produto.codigo,
      preco_unitario_cents: preco,
      quantidade,
    });
    const atividade = buildLeadActivityRow({
      organizationId: org,
      leadId,
      contactId: contato,
      type: "lead_edited",
      sourceModule: "crm",
      sourceId: leadId,
      actor: ctx.actor,
      reason: `Acrescentou o produto ${produto.nome} com preço conferido no catálogo externo`,
      payload: { fields: ["produtos"], product_id: produto.id, preco_unitario_cents: preco },
    });
    await db.query(
      `insert into crm_lead_activities
       (organization_id, lead_id, contact_id, type, source_module, source_id, actor_kind, actor_agent_id, reason, payload)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [atividade.organization_id, atividade.lead_id, atividade.contact_id, atividade.type,
        atividade.source_module, atividade.source_id, atividade.actor_kind, atividade.actor_agent_id,
        atividade.reason, atividade.payload],
    );
  }

  const cotacao = {
    permitido: true as const,
    codigo: produto.codigo,
    nome: produto.nome,
    estoque,
    atualizou_preco: atualizouPreco,
  };
  if (itemPrecisaRevisao) {
    return {
      ...cotacao,
      preco_catalogo: formatCentsBRL(preco),
      preco_catalogo_cents: preco,
      item: {
        status: "revisao_necessaria" as const,
        motivo: "A cotação existente foi preservada e precisa de revisão da equipe. Informe isso ao cliente sem apresentar o preço atual do catálogo como preço da cotação.",
        id: itemId,
        ...(itens.length === 1 && itemAnterior ? {
          quantidade: itemAnterior.quantidade,
          preco_unitario: formatCentsBRL(Number(itemAnterior.preco_unitario_cents)),
        } : {}),
      },
    };
  }

  return {
    ...cotacao,
    preco: formatCentsBRL(preco),
    preco_cents: preco,
    item:
      !leadId ? null
      : itemAnterior ? { status: "ja_vinculado", id: itemId }
      : semEstoqueParaItem ? { status: "estoque_insuficiente", id: null }
      : { status: "vinculado", id: itemId },
  };
}

async function auditar(
  db: PoolClient,
  ctx: ContextoDaOperacao,
  action: "catalog_product.updated" | "lead_product.added",
  resourceType: "catalog_products" | "crm_lead_products",
  idDoRecurso: string,
  metadata: Record<string, unknown>,
) {
  await db.query(
    `insert into api_audit_log
     (organization_id, actor_api_token_id, action, resource_type, resource_id, request_id, bypassed_rls, metadata)
     values ($1, $2, $3, $4, $5, $6, true, $7)`,
    [ctx.org, ctx.actor.api_token_id ?? null, action, resourceType, idDoRecurso, ctx.requestId,
      { ...metadata, origem: "catalogo_externo", conexao_id: ctx.conexaoId, agent_id: ctx.actor.agent_id }],
  );
}
