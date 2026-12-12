import { z } from "zod";

import { INTERVALOS } from "@/lib/cobranca/vocabulario";

/**
 * O plano de cobrança da instalação (`cobranca_planos`, spec da cobrança §2.2).
 * São os mesmos limites dos CHECKs da tabela, para a recusa sair com nome antes
 * do banco. A régua é a mesma na rota e no formulário de /admin/cobranca.
 * `moeda` não entra: é BRL, fixada pelo default e pelo CHECK.
 */
const INT4_MAX = 2_147_483_647;
const campos = {
  nome: z.string().trim().min(1).max(60),
  preco_cents: z.number().int().min(500, "O preço mínimo é R$ 5,00: abaixo disso o boleto não sai."),
  intervalo: z.enum(INTERVALOS),
  trial_dias: z.number().int().min(0).max(90),
  max_assentos: z.number().int().min(1).max(INT4_MAX).nullable(),
  max_canais: z.number().int().min(1).max(INT4_MAX).nullable(),
  teto_ia_usd_cents: z.number().int().min(100).max(INT4_MAX).nullable(),
  max_pipelines: z.number().int().min(1).max(INT4_MAX).nullable(),
  max_etapas_por_pipeline: z.number().int().min(2).max(INT4_MAX).nullable(),
  max_leads: z.number().int().min(1).max(INT4_MAX).nullable(),
  max_automacoes: z.number().int().min(1).max(INT4_MAX).nullable(),
  max_webhooks: z.number().int().min(1).max(INT4_MAX).nullable(),
  // Otis: franquia do mês (nulo = o plano não usa coins) e os tetos do agente
  // (nulo = sem teto), com as mesmas faixas dos campos do agente.
  franquia_coins: z.number().int().min(0).max(INT4_MAX).nullable(),
  max_passos_agente: z.number().int().min(1).max(25).nullable(),
  max_mensagens_historico: z.number().int().min(0).max(200).nullable(),
  max_tokens_historico: z.number().int().min(0).max(50_000).nullable(),
  max_trechos_base: z.number().int().min(1).max(20).nullable(),
  libera_api: z.boolean(),
  padrao_no_cadastro: z.boolean(),
  oferecido_ao_cliente: z.boolean(),
};

export const novoPlanoSchema = z.strictObject({
  nome: campos.nome,
  preco_cents: campos.preco_cents,
  intervalo: campos.intervalo,
  trial_dias: campos.trial_dias,
  max_assentos: campos.max_assentos.optional(),
  max_canais: campos.max_canais.optional(),
  teto_ia_usd_cents: campos.teto_ia_usd_cents.optional(),
  max_pipelines: campos.max_pipelines.optional(),
  max_etapas_por_pipeline: campos.max_etapas_por_pipeline.optional(),
  max_leads: campos.max_leads.optional(),
  max_automacoes: campos.max_automacoes.optional(),
  max_webhooks: campos.max_webhooks.optional(),
  franquia_coins: campos.franquia_coins.optional(),
  max_passos_agente: campos.max_passos_agente.optional(),
  max_mensagens_historico: campos.max_mensagens_historico.optional(),
  max_tokens_historico: campos.max_tokens_historico.optional(),
  max_trechos_base: campos.max_trechos_base.optional(),
  libera_api: campos.libera_api.optional(),
  padrao_no_cadastro: campos.padrao_no_cadastro.optional(),
  oferecido_ao_cliente: campos.oferecido_ao_cliente.optional(),
});

export const edicaoDoPlanoSchema = z
  .strictObject({ ...campos, arquivado: z.boolean() })
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Nada para mudar.");

export const COLUNAS_DO_PLANO =
  "id, nome, preco_cents, moeda, intervalo, trial_dias, max_assentos, max_canais, teto_ia_usd_cents, max_pipelines, max_etapas_por_pipeline, max_leads, max_automacoes, max_webhooks, franquia_coins, max_passos_agente, max_mensagens_historico, max_tokens_historico, max_trechos_base, libera_api, padrao_no_cadastro, oferecido_ao_cliente, arquivado_em, created_at, updated_at";
