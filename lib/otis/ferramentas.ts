/**
 * AS FERRAMENTAS DO ASSISTENTE OTIS.
 *
 * Organização, usuário e papel vêm do servidor e ficam presos no fechamento:
 * nenhuma ferramenta os aceita como argumento, então texto injetado em nome de
 * funil, etapa ou mensagem não tem como trocar de empresa nem de pessoa.
 *
 * As leituras de CRM rodam COMO a pessoa (`lerComoUsuario`): a mesma RLS que
 * desenha a tela dela decide o que a consulta devolve. A única ferramenta que
 * "escreve" não escreve: anota uma proposta, que só vira ação quando a pessoa
 * confirma na interface (`app/api/v1/otis/propostas/[id]/confirmar`).
 */
import type pg from "pg";
import { z } from "zod";

import { tool, type ToolSet } from "@/lib/agent-engine/edge/llm/run-model-call";
import { PONTOS_DE_IA } from "@/lib/ai/pontos/registro";
import { roleAtLeast, type Role } from "@/lib/auth/types";
import { logger } from "@/lib/logger";
import { lerAbandonoHoras } from "@/lib/metrics/atrito";
import { agentCreateSchema } from "@/lib/ai/guardrails-schema";
import { createAutomationRuleSchema } from "@/lib/schemas/webhooks";

import type { PropostaDoOtis } from "./propostas";

/** Consultas por pergunta; depois disso o modelo é mandado responder com o que tem. */
export const MAX_CONSULTAS_POR_PERGUNTA = 4;
const MAX_CARACTERES_DO_RESULTADO = 6000;

export interface ContextoDasFerramentas {
  db: pg.Pool;
  organizationId: string;
  userId: string;
  papel: Role;
  aoPropor(proposta: PropostaDoOtis): void;
}

/**
 * Transação SOMENTE LEITURA com o papel e o JWT da pessoa: a RLS vale como na
 * tela dela. Se o `rollback` falhar, a conexão é destruída — devolvê-la ao pool
 * com a identidade de alguém seria vazamento para o próximo uso.
 */
export async function lerComoUsuario<T>(
  db: pg.Pool,
  userId: string,
  ler: (c: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const c = await db.connect();
  let quebrada = false;
  try {
    await c.query("begin read only");
    await c.query("set local role authenticated");
    await c.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: userId, role: "authenticated" }),
    ]);
    return await ler(c);
  } finally {
    await c.query("rollback").catch(() => {
      quebrada = true;
    });
    c.release(quebrada);
  }
}

const periodo = z.object({
  dias: z.number().int().min(1).max(90).optional().describe("Tamanho do período em dias. Padrão: 30."),
});

const inicioDe = (dias = 30) => new Date(Date.now() - dias * 86_400_000).toISOString();
const RECADINHO_DA_PROPOSTA = "Proposta preparada; NADA foi criado ainda. Peça para a pessoa conferir e tocar em Confirmar.";

export function ferramentasDoOtis(ctx: ContextoDasFerramentas): ToolSet {
  const { db, organizationId: org, userId, papel } = ctx;
  let consultas = 0;

  const consulta = async (nome: string, ler: () => Promise<unknown>): Promise<string> => {
    if (++consultas > MAX_CONSULTAS_POR_PERGUNTA) {
      return "Limite de consultas desta pergunta atingido. Responda agora com o que já tem.";
    }
    try {
      return JSON.stringify(await ler()).slice(0, MAX_CARACTERES_DO_RESULTADO);
    } catch (erro) {
      logger.warn("otis.ferramenta_falhou", {
        organization_id: org,
        ferramenta: nome,
        error: erro instanceof Error ? erro.message : String(erro),
      });
      return "Não consegui ler esse dado agora. Diga isso à pessoa, sem estimar números.";
    }
  };

  const ferramentas: ToolSet = {};

  if (roleAtLeast(papel, "agent")) {
    ferramentas.resumo_de_vendas = tool({
      description:
        "Números de vendas de um funil no período (comparado ao anterior): ganhos, perdidos, carteira aberta, etapas e motivos de perda. Valores em centavos.",
      inputSchema: periodo.extend({
        funil: z.string().max(80).optional().describe("Nome do funil. Sem ele, o funil padrão."),
      }),
      execute: ({ dias, funil }) =>
        consulta("resumo_de_vendas", () =>
          lerComoUsuario(db, userId, async (c) => {
            const { rows: funis } = await c.query<{ id: string; name: string }>(
              `select id, name from crm_pipelines
                where organization_id = $1 and not is_archived
                order by is_default desc, position limit 20`,
              [org],
            );
            const pedido = funil?.trim().toLowerCase();
            const escolhido = pedido ? funis.find((f) => f.name.toLowerCase().includes(pedido)) : funis[0];
            if (!escolhido) return { erro: "funil não encontrado", funis: funis.map((f) => f.name) };
            const { rows } = await c.query<{ d: Record<string, unknown> }>(
              "select fn_dashboard_vendas($1, $2, $3, now()) as d",
              [org, escolhido.id, inicioDe(dias)],
            );
            const d = rows[0]?.d ?? {};
            // Sem `ranking` nem `parados`: trazem pessoas e títulos de negócio,
            // que a resposta não precisa.
            return {
              funil: escolhido.name,
              funis: funis.map((f) => f.name),
              dias: dias ?? 30,
              periodo: d.periodo,
              carteira_aberta: d.carteira,
              etapas: d.fluxo,
              motivos_de_perda: d.perdas,
            };
          }),
        ),
    });
    ferramentas.resumo_de_atendimento = tool({
      description:
        "Números do atendimento no período: tempo de espera, pedidos de pessoa, abandonos, envios por IA e por pessoas. Campo null significa não medido.",
      inputSchema: periodo,
      execute: ({ dias }) =>
        consulta("resumo_de_atendimento", () =>
          lerComoUsuario(db, userId, async (c) => {
            // A mesma régua de abandono da tela de métricas.
            const config = await c.query<{ settings: unknown }>("select settings from organizations where id = $1", [org]);
            const { rows } = await c.query<{ d: unknown }>("select fn_atrito_metrics($1, $2, now(), $3) as d", [
              org,
              inicioDe(dias),
              lerAbandonoHoras(config.rows[0]?.settings),
            ]);
            return rows[0]?.d ?? null;
          }),
        ),
    });
  }

  if (roleAtLeast(papel, "manager")) {
    ferramentas.consumo_de_ia = tool({
      description: "Otis Coins gastos no período, por tipo de ação, e o saldo atual.",
      inputSchema: periodo,
      execute: ({ dias }) =>
        consulta("consumo_de_ia", () =>
          lerComoUsuario(db, userId, async (c) => {
            const { rows } = await c.query<{ purpose: string; coins: number }>(
              `select purpose, sum(coins) as coins from llm_calls
                where organization_id = $1 and created_at between $2 and now()
                group by purpose having sum(coins) > 0`,
              [org, inicioDe(dias)],
            );
            const saldo = await c.query(
              "select franquia_coins + recarga_coins as saldo, franquia_concedida as franquia_mensal from otis_saldos where organization_id = $1",
              [org],
            );
            const porAcao = rows
              .map((p) => ({
                acao: PONTOS_DE_IA.find((x) => x.id === p.purpose)?.rotulo ?? "Outras",
                coins: Number(p.coins),
              }));
            return {
              dias: dias ?? 30,
              coins_no_periodo: porAcao.reduce((s, p) => s + p.coins, 0),
              por_acao: porAcao,
              saldo: saldo.rows[0] ?? "empresa sem cobrança por coins",
            };
          }),
        ),
    });
    ferramentas.propor_criar_funil = tool({
      description:
        "Prepara a criação de um funil de vendas para a pessoa CONFIRMAR na tela. Não cria nada. Use só quando a própria pessoa pedir para criar um funil.",
      inputSchema: z.object({
        nome: z.string().trim().min(1).max(80),
        descricao: z.string().trim().max(280).optional(),
      }),
      execute: async ({ nome, descricao }) => {
        ctx.aoPropor({ acao: "criar_funil", dados: { name: nome, description: descricao || null } });
        return RECADINHO_DA_PROPOSTA;
      },
    });
    ferramentas.propor_criar_automacao = tool({
      description:
        "Prepara uma automação desativada para a pessoa confirmar. Use apenas se a pessoa pedir para criar uma automação e informar o evento e o que deve acontecer. Não invente IDs. Nunca solicite nem inclua segredos de webhook.",
      inputSchema: createAutomationRuleSchema,
      execute: async (dados) => {
        if (dados.actions.some((acao) => acao.type === "call_webhook" && (acao.config.secret || acao.config.secret_enc))) {
          return "Use a tela de Automações para configurar o segredo de webhook.";
        }
        ctx.aoPropor({ acao: "criar_automacao", dados });
        return RECADINHO_DA_PROPOSTA;
      },
    });
  }

  if (roleAtLeast(papel, "admin")) {
    ferramentas.propor_criar_agente = tool({
      description: "Prepara um rascunho de agente de IA para confirmação. Use apenas quando a pessoa pedir para criar um agente.",
      inputSchema: agentCreateSchema,
      execute: async (dados) => {
        ctx.aoPropor({ acao: "criar_agente", dados });
        return RECADINHO_DA_PROPOSTA;
      },
    });
    ferramentas.plano_da_empresa = tool({
      description: "O plano contratado pela empresa e a franquia mensal de Otis Coins.",
      inputSchema: z.object({}),
      execute: () =>
        consulta("plano_da_empresa", async () => {
          // `cobranca_planos` não é legível pela sessão: leitura do servidor,
          // presa à organização e só para o papel que vê a tela do plano.
          const { rows } = await db.query(
            `select p.nome, p.intervalo, p.preco_cents, p.franquia_coins, a.estado
               from cobranca_assinaturas a join cobranca_planos p on p.id = a.plano_id
              where a.organization_id = $1`,
            [org],
          );
          return rows[0] ?? "empresa sem assinatura";
        }),
    });
  }

  return ferramentas;
}
