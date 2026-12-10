import type { SupabaseClient } from "@supabase/supabase-js";

import { traduzir } from "@/lib/i18n/dicionario";
import type { Idioma } from "@/lib/i18n/idiomas";
import { logger } from "@/lib/logger";

/**
 * OS TETOS DO PLANO NO AGENTE (migration 0730). O preço por operação é fixo, então
 * o plano limita o quanto um agente pode ser configurado para gastar em cada uma.
 *
 * Só entra aqui o que o motor LÊ. `token_budget` e `cost_budget_cents` não têm
 * leitor em `lib/agent-engine`, e teto sobre eles seria enfeite.
 *
 * Campo ausente = sem teto: cobrança desligada, org isenta, plano sem número — ou
 * falha de leitura, que nunca derruba atendimento nem salvamento.
 */
export const RECURSO_DO_TETO = {
  max_steps: "agente_passos",
  history_message_window: "agente_mensagens",
  history_token_window: "agente_tokens_historico",
  rag_top_k: "agente_trechos",
} as const;

export type CampoComTeto = keyof typeof RECURSO_DO_TETO;
export type TetosDoAgente = Partial<Record<CampoComTeto, number>>;
export type ValoresDoAgente = Partial<Record<CampoComTeto, number | null>>;

export const CAMPOS_COM_TETO = Object.keys(RECURSO_DO_TETO) as CampoComTeto[];

const FRASE: Record<CampoComTeto, string> = {
  max_steps: "Seu plano permite até {n} ações por atendimento. Um plano maior libera mais.",
  history_message_window: "Seu plano permite até {n} mensagens anteriores. Um plano maior libera mais.",
  history_token_window: "Seu plano permite histórico de até {n} de tamanho. Um plano maior libera mais.",
  rag_top_k: "Seu plano permite até {n} trechos da base de conhecimento por consulta. Um plano maior libera mais.",
};

export function mensagemDoTeto(campo: CampoComTeto, teto: number, idioma: Idioma): string {
  return traduzir(FRASE[campo], idioma).replace("{n}", String(teto));
}

/** O primeiro campo acima do teto, ou `null`. */
export function acimaDoTeto(
  valores: ValoresDoAgente,
  tetos: TetosDoAgente,
): { campo: CampoComTeto; teto: number } | null {
  for (const campo of CAMPOS_COM_TETO) {
    const valor = valores[campo];
    const teto = tetos[campo];
    if (typeof valor === "number" && teto !== undefined && valor > teto) return { campo, teto };
  }
  return null;
}

export async function lerTetosDoAgente(db: SupabaseClient, organizationId: string): Promise<TetosDoAgente> {
  const tetos: TetosDoAgente = {};
  try {
    await Promise.all(
      CAMPOS_COM_TETO.map(async (campo) => {
        const { data, error } = await db.rpc("fn_limite_do_plano", {
          p_org: organizationId,
          p_recurso: RECURSO_DO_TETO[campo],
        });
        if (error) throw new Error(error.message);
        if (typeof data === "number") tetos[campo] = data;
      }),
    );
  } catch (e) {
    logger.warn("tetos do agente: leitura falhou, seguindo sem teto", {
      organization_id: organizationId,
      error: e instanceof Error ? e.message.slice(0, 160) : String(e),
    });
    return {};
  }
  return tetos;
}

/** A recusa do servidor ao salvar/publicar: a frase para a pessoa, ou `null` se cabe. */
export async function recusaDoTeto(
  db: SupabaseClient,
  organizationId: string,
  valores: ValoresDoAgente,
  idioma: Idioma,
): Promise<{ message: string; campo: CampoComTeto; teto: number } | null> {
  const excesso = acimaDoTeto(valores, await lerTetosDoAgente(db, organizationId));
  return excesso ? { ...excesso, message: mensagemDoTeto(excesso.campo, excesso.teto, idioma) } : null;
}
