import type { Pool, PoolClient } from "pg";

import { guardServiceEffect } from "@/lib/atendimento/fronteira-server";
import { copiarFotosDaOrigem } from "@/lib/catalogo/fotos-da-origem";
import { abrirAcesso } from "@/lib/external-db/acesso";
import { consultar } from "@/lib/external-db/conexao";
import { buildLeadActivityRow } from "@/lib/leads/activity-emitter";
import { logger } from "@/lib/logger";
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
  /** SKU que o cliente TROCOU por este: sai do negócio quando o novo entra. */
  substitui_sku?: string;
}

type Produto = { id: string; codigo: string; nome: string; preco_cents: string; moeda: string };
type Item = { id: string; quantidade: number; preco_unitario_cents: string };
type Variante = {
  id: string | null;
  sku: string | null;
  preco: string | null;
  estoque: string | null;
  modelo: string | null;
  categoria: string | null;
  armazenamento: string | null;
  memoria: string | null;
  tamanho: string | null;
  cor: string | null;
  estado: string | null;
  imagens: unknown;
};

/** Produto que esta cotação cadastrou, com as fotos que a origem informou. */
type Cadastro = { id: string; imagens: string[] };

/**
 * O nome que a variante ganha no catálogo do CRM: o modelo e o que distingue a
 * variante ("Iphone 17 Pro 256GB Azul"). Seminovo entra no nome porque é outro
 * produto para quem compra, com outro preço.
 */
export function nomeDaVariante(v: Pick<Variante, "modelo" | "armazenamento" | "memoria" | "tamanho" | "cor" | "estado">) {
  const partes = [v.modelo, v.armazenamento, v.memoria, v.tamanho, v.cor, v.estado === "Seminovo" ? "Seminovo" : null];
  return partes.map((p) => p?.trim()).filter(Boolean).join(" ").slice(0, 200);
}

function urlsDasImagens(imagens: unknown): string[] {
  return Array.isArray(imagens) ? imagens.filter((u): u is string => typeof u === "string" && u.trim() !== "") : [];
}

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
  const saida: { cadastro: Cadastro | null } = { cadastro: null };
  let resultado: Awaited<ReturnType<typeof cotarERegistrar>>;
  try {
    await db.query("begin");
    await db.query("set local lock_timeout = '5s'");
    await db.query("set local idle_in_transaction_session_timeout = '25s'");
    resultado = await cotarERegistrar(db, acesso.pool, input, {
      org,
      contato,
      funis: autorizacao.funis,
      conexaoId,
      requestId: ctx.requestId,
      actor: ctx.actor,
    }, saida);
    confirmando = resultado.permitido;
    await db.query(confirmando ? "commit" : "rollback");
  } catch (erro) {
    descartarCliente = await db.query("rollback").then(() => false, () => true);
    if (descartarCliente || confirmando) {
      throw new Error("cotacao_externa_desfecho_incerto", { cause: erro });
    }
    throw new Error("cotacao_externa_indisponivel", { cause: erro });
  } finally {
    db.release(descartarCliente);
  }
  // Fora da transação: a foto completa o cadastro, mas baixar da origem não
  // pode segurar trava nem desfazer a cotação que já foi confirmada.
  if (confirmando && saida.cadastro) {
    await copiarFotosDaOrigem(org, saida.cadastro.id, saida.cadastro.imagens, ctx.requestId).catch((erro) => {
      logger.warn("[catalogo/cotacao] fotos da origem não copiadas", {
        detalhe: erro instanceof Error ? erro.message : String(erro),
        requestId: ctx.requestId,
      });
    });
  }
  return resultado;
}

interface ContextoDaOperacao {
  org: string;
  contato: string;
  funis: readonly string[];
  conexaoId: string;
  requestId: string;
  actor: Extract<McpContext["actor"], { type: "ai_agent" }>;
}

async function cotarERegistrar(
  db: PoolClient,
  externo: Pool,
  input: Entrada,
  ctx: ContextoDaOperacao,
  saida: { cadastro: Cadastro | null },
) {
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
  const lerProduto = () => db.query<Produto>(
    `select id, codigo, nome, preco_cents::text, moeda from catalog_products
      where organization_id = $1 and lower(codigo) = lower($2) and ativo
      limit 2 for update`,
    [org, input.sku],
  );
  const { rows: produtos } = await lerProduto();
  // Nenhum produto ainda é o caso normal: o catálogo da origem é a fonte, e a
  // variante entra no CRM na primeira cotação. Dois com o mesmo código, não.
  if (produtos.length > 1) {
    return recusa("sku_sem_correspondencia", "A equipe precisa conferir o SKU no catálogo do CRM antes de cotar.");
  }
  let produto = produtos[0];
  if (produto && produto.moeda !== "BRL") {
    return recusa("moeda_incompativel", "A equipe precisa conferir a moeda do produto antes de cotar.");
  }

  const { rows: variantes } = await consultar<Variante>(
    externo,
    `select variante->>'variante_id' as id, btrim(variante->>'sku') as sku,
            variante->>'preco' as preco, variante->>'variante_estoque' as estoque,
            nome as modelo, categoria,
            variante->>'armazenamento' as armazenamento, variante->>'memoria' as memoria,
            variante->>'tamanho' as tamanho, variante->>'cor' as cor,
            variante->>'estado' as estado, variante->'imagens' as imagens
       from public.product_catalog_ia
       cross join lateral jsonb_array_elements(variantes_disponiveis) as variant(variante)
      where lower(btrim(variante->>'sku')) = lower($1)
      limit 2`,
    [produto?.codigo ?? input.sku],
  );
  const variante = variantes[0];
  if (variantes.length !== 1 || !variante?.id?.trim() || !variante.sku?.trim()) {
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

  const itens = leadId && produto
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
  const precoAnterior = produto ? Number(produto.preco_cents) : preco;
  const atualizouPreco = precoAnterior !== preco;

  // A leitura pode ter demorado. Confira a autorização do turno na fronteira
  // do primeiro efeito, além da checagem já feita pelo runtime MCP.
  await guardServiceEffect(db);
  if (!produto) {
    const codigo = variante.sku!.trim();
    const novo = await db.query<Produto>(
      `insert into catalog_products
       (organization_id, codigo, nome, categoria, preco_cents, moeda, ativo, origem, controla_estoque)
       values ($1, $2, $3, $4, $5, 'BRL', true, 'catalogo_externo', false)
       on conflict (organization_id, codigo) do nothing
       returning id, codigo, nome, preco_cents::text, moeda`,
      [org, codigo, nomeDaVariante(variante) || codigo, variante.categoria?.trim() || null, preco],
    );
    // Sem linha devolvida: outra cotação cadastrou a mesma variante agora, ou
    // existe um produto DESATIVADO com este código — e quem desativou decidiu.
    produto = novo.rows[0] ?? (await lerProduto()).rows[0];
    if (!produto) {
      return recusa("produto_desativado", "O produto está desativado no catálogo do CRM. A equipe precisa conferir.");
    }
    if (novo.rows[0]) {
      await auditar(db, ctx, "catalog_product.created", "catalog_products", produto.id, {
        codigo,
        variante_id: variante.id,
        preco_cents: preco,
      });
      saida.cadastro = { id: produto.id, imagens: urlsDasImagens(variante.imagens) };
    }
  }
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
    await registrarNaTimeline(
      db, ctx, leadId,
      `Acrescentou o produto ${produto.nome} com preço conferido no catálogo externo`,
      { fields: ["produtos"], product_id: produto.id, preco_unitario_cents: preco },
    );
  }

  // Troca: o antigo só sai DEPOIS de o novo estar no negócio, na mesma transação.
  // Item com desconto foi negociado por uma pessoa e não é a IA que o apaga.
  const antigo = input.substitui_sku?.trim().toLowerCase();
  const novoNoNegocio = Boolean(itemId) && !itemPrecisaRevisao;
  let substituido: boolean | undefined;
  if (leadId && antigo && antigo !== produto.codigo.toLowerCase()) {
    const removidos = novoNoNegocio
      ? (await db.query<{ id: string; nome: string }>(
        `delete from crm_lead_products
          where organization_id = $1 and lead_id = $2 and desconto_cents = 0
            and product_id in (select id from catalog_products
                                where organization_id = $1 and lower(codigo) = $3)
          returning id, nome`,
        [org, leadId, antigo],
      )).rows
      : [];
    substituido = removidos.length > 0;
    for (const removido of removidos) {
      await auditar(db, ctx, "lead_product.removed", "crm_lead_products", removido.id, {
        lead_id: leadId,
        substituido_por: produto.codigo,
      });
      await registrarNaTimeline(db, ctx, leadId, `Trocou o produto ${removido.nome} por ${produto.nome}`, {
        fields: ["produtos"],
        product_id: produto.id,
      });
    }
  }
  // Os resultados de turnos anteriores não ficam com o modelo: sem esta lista ele
  // não teria como saber qual SKU o cliente está trocando.
  const itensDoNegocio = leadId
    ? (await db.query<{ sku: string; nome: string; quantidade: number }>(
      `select p.codigo as sku, i.nome, i.quantidade from crm_lead_products i
         join catalog_products p on p.organization_id = i.organization_id and p.id = i.product_id
        where i.organization_id = $1 and i.lead_id = $2
        order by i.created_at`,
      [org, leadId],
    )).rows
    : undefined;

  const cotacao = {
    ...(substituido === undefined ? {} : { substituido }),
    ...(itensDoNegocio ? { itens_do_negocio: itensDoNegocio } : {}),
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

async function registrarNaTimeline(
  db: PoolClient,
  ctx: ContextoDaOperacao,
  leadId: string,
  motivo: string,
  payload: Record<string, unknown>,
) {
  const atividade = buildLeadActivityRow({
    organizationId: ctx.org,
    leadId,
    contactId: ctx.contato,
    type: "lead_edited",
    sourceModule: "crm",
    sourceId: leadId,
    actor: ctx.actor,
    reason: motivo,
    payload,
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

async function auditar(
  db: PoolClient,
  ctx: ContextoDaOperacao,
  action: "catalog_product.created" | "catalog_product.updated" | "lead_product.added" | "lead_product.removed",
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
