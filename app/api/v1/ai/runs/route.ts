/**
 * GET /api/v1/ai/runs — as execuções de IA, com o que deu errado.
 *
 * A tela de uso (`/app/ai/usage`) responde "quanto gastei". Esta responde "o que
 * aconteceu, e por que falhou" — que é outra pergunta e não tinha lugar nenhum.
 *
 * Filtros: ponto (`purpose`) e status. Provedor, modelo e mensagem crua ficam
 * em `llm_calls` para quem administra a plataforma e não saem por aqui.
 */
import { semCusto, veCustoDeIa } from "@/lib/ai/custo-visivel";
import { z } from "zod";
import type { NextRequest } from "next/server";

import { fail, ok } from "@/lib/api/wrappers";
import { requireRole } from "@/lib/auth/require-role";

import { PONTO_POR_ID } from "@/lib/ai/pontos/registro";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { traduzir } from "@/lib/i18n/dicionario";

export const dynamic = "force-dynamic";

/**
 * O que fazer a respeito, por código de erro.
 *
 * O `error_code` já é normalizado no seam pela AÇÃO que o problema exige. Aqui
 * essa ação vira frase — porque um painel que mostra `credencial_recusada` e
 * para por aí devolve ao operador o mesmo trabalho de adivinhação que ele tinha
 * antes de a tela existir.
 */
const AVISE_A_PLATAFORMA =
  "A inteligência artificial desta instalação não está configurada corretamente. Avise o administrador da plataforma.";

const O_QUE_FAZER: Record<string, string> = {
  credencial_recusada: AVISE_A_PLATAFORMA,
  modelo_inexistente: AVISE_A_PLATAFORMA,
  modelo_sem_ferramentas: AVISE_A_PLATAFORMA,
  limite_ou_saldo:
    "O serviço de inteligência artificial recusou por limite de uso. Avise o administrador da plataforma.",
  provedor_indisponivel:
    "O serviço de inteligência artificial está fora do ar ou demorou demais. Costuma se resolver sozinho; se persistir, avise o administrador da plataforma.",
  // A única linha desta tabela em que o produto parou de propósito. Ela existe
  // porque o `throw` do gate de orçamento caía FORA do `try` que grava a falha:
  // a tela que nasceu para explicar o silêncio da IA nunca mostrava o único
  // caso em que o silêncio é intencional.
  orcamento_esgotado:
    "A IA parou porque o uso do mês atingiu o limite definido. Fale com o suporte para ajustar o limite.",
  otis_coins_esgotados:
    "A IA parou porque os Otis Coins acabaram. Veja o saldo em Uso de IA; se você não administra a empresa, fale com o administrador.",
  limite_anti_loop:
    "A IA não rodou porque esta conversa passou do limite de uso automático. Ela está na fila humana; devolva para a IA quando quiser.",
  erro_desconhecido:
    "Não conseguimos classificar esta falha. Se ela continuar, avise o administrador da plataforma.",
};

const COLUNAS = "id, purpose, status, error_code, origem_da_escolha, input_tokens, output_tokens, latency_ms, created_at";
const COLUNAS_COM_CUSTO = `${COLUNAS}, cost_cents` as const;

const filtrosDaQuery = z.object({
  purpose: z.string().min(1).max(64).optional(),
  status: z.enum(["ok", "erro"]).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

export async function GET(req: NextRequest): Promise<Response> {
  const authz = await requireRole("manager", { resource: "ai_runs" });
  if (!authz.ok) return authz.response;
  const t = (texto: string) => traduzir(texto, authz.user.idioma);
  const { org } = authz;

  // Zod na query string, como a rota irmã de uso já faz. `Math.min(Number(…))`
  // não valida nada: `?limit=abc` virava `NaN` e `?limit=-5` passava direto,
  // o PostgREST recusava, e o erro dele voltava como **500** com a mensagem
  // crua no corpo — resposta de servidor para um erro do cliente.
  const filtros = filtrosDaQuery.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!filtros.success) {
    return fail("invalid_query", t("filtros inválidos"), 422, { details: filtros.error.issues });
  }
  const { purpose, status, limit: limite } = filtros.data;

  const comCusto = veCustoDeIa(authz.user);
  const db = comCusto ? createAdminClient() : await createClient();
  const chamadas = db.from("llm_calls");
  const projecao = comCusto ? chamadas.select(COLUNAS_COM_CUSTO) : chamadas.select(COLUNAS);
  let q = projecao
    .eq("organization_id", org.orgId)
    .order("created_at", { ascending: false })
    .limit(limite);

  if (purpose) q = q.eq("purpose", purpose);
  if (status) q = q.eq("status", status);

  const { data, error } = await q;
  if (error) return fail("query_failed", error.message, 500);

  const execucoes = (data ?? []).map(({ origem_da_escolha, ...linha }) => {
    const l = semCusto(linha, authz.user, ["cost_cents"]);
    const ponto = PONTO_POR_ID.get(l.purpose);
    return {
      ...l,
      // O nome de gente do ponto. Sem isto a tela mostraria `flywheel_judge`, e
      // o operador não tem por que saber o que é isso.
      pontoRotulo: ponto?.rotulo ?? l.purpose,
      // A consequência daquele ponto falhar, que é o que liga uma linha de log
      // a algo que a pessoa já viu acontecer no negócio dela. Só em `erro`, e
      // só quando alguém ficou sem decisão — e não ficou quando
      // `economico_coberto_pela_reserva`: o modelo econômico foi recusado e a
      // mesma chamada se repetiu no modelo de antes.
      consequencia:
        l.status === "erro" && origem_da_escolha !== "economico_coberto_pela_reserva"
          ? (ponto?.sintomaDeFalha ?? null)
          : null,
      oQueFazer: l.status === "erro" ? (O_QUE_FAZER[l.error_code ?? ""] ?? null) : null,
    };
  });

  // O resumo existe para a tela abrir respondendo "está tudo bem?" antes de
  // obrigar a ler cem linhas.
  const erros = execucoes.filter((e) => e.status === "erro");
  const porCodigo = new Map<string, number>();
  for (const e of erros) porCodigo.set(e.error_code ?? "?", (porCodigo.get(e.error_code ?? "?") ?? 0) + 1);

  return ok({
    execucoes,
    resumo: {
      total: execucoes.length,
      erros: erros.length,
      porCodigo: [...porCodigo.entries()].map(([codigo, quantas]) => ({
        codigo,
        quantas,
        oQueFazer: O_QUE_FAZER[codigo] ?? null,
      })),
    },
  });
}
