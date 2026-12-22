import { z } from "zod";

import { LEAD_STAGES } from "@/lib/agent-engine/agent/lead-state";
import { COR_DE_ETAPA } from "@/lib/kanban/cor-da-etapa";
import { slugDeNome } from "@/lib/leads/stage-editing";

/**
 * O contrato do salvamento ÚNICO da tela de configuração do funil (v8).
 *
 * A tela edita um rascunho e manda o estado FINAL desejado de uma vez; quem decide
 * se é possível é `fn_pipeline_apply_config` (migration 0761), numa transação só.
 * Este arquivo só valida o FORMATO (Zod) e traduz o que o banco recusa.
 */

export type MomentoDoAgente = (typeof LEAD_STAGES)[number];
export type AcaoDaRegra = "none" | "move" | "copy";

const idOuTemporario = z.string().min(1).max(64);

const etapaSchema = z
  .object({
    /** `null` = etapa nova (então `temp_id` é obrigatório). */
    id: z.string().uuid().nullable(),
    temp_id: idOuTemporario.optional(),
    name: z.string().max(80),
    color: z.string().regex(COR_DE_ETAPA).nullable(),
    win_probability: z.number().int().min(0).max(100).nullable(),
    // 1 a 8760 horas (mesma régua de `validarJanelaDeEsfriamento`); `null` = padrão.
    expected_duration_hours: z.number().int().min(1).max(8760).nullable(),
    avisar_na_central: z.boolean(),
    is_won: z.boolean(),
    is_lost: z.boolean(),
    archived: z.boolean(),
  })
  .strict()
  .refine((e) => e.id !== null || !!e.temp_id, { message: "temp_id obrigatório em etapa nova" });

const motivoDePerdaSchema = z.union([
  z.string().min(1).max(120),
  z.object({ label: z.string().min(1).max(120), categoria: z.string().min(1).max(40) }).strict(),
]);

export const configDoFunilSchema = z
  .object({
    expected_revision: z.string().min(1),
    stages: z.array(etapaSchema).min(1).max(100),
    /** Etapas EXCLUÍDAS de vez (não aparecem em `stages`). */
    deletes: z.array(z.object({ stage_id: z.string().uuid() }).strict()).max(100).default([]),
    /** Transferência de leads de uma etapa que sai (arquivada ou excluída). */
    moves: z
      .array(
        z
          .object({
            stage_id: z.string().uuid(),
            dest_pipeline_id: z.string().uuid(),
            dest_stage_id: idOuTemporario,
            expected_leads: z.number().int().min(0),
          })
          .strict(),
      )
      .max(100)
      .default([]),
    pipeline: z
      .object({
        vocabulary_won: z.string().min(1).max(60),
        vocabulary_lost: z.string().min(1).max(60),
        won_reasons: z.array(z.string().min(1).max(120)).max(1000),
        lost_reasons: z.array(motivoDePerdaSchema).max(1000),
        won_reason_required: z.boolean(),
        lost_reason_required: z.boolean(),
      })
      .strict(),
    rules: z
      .array(
        z
          .object({
            momento: z.enum(LEAD_STAGES as unknown as [string, ...string[]]),
            acao: z.enum(["none", "move", "copy"]),
            dest_pipeline_id: z.string().uuid().nullable(),
            dest_stage_id: idOuTemporario.nullable(),
          })
          .strict()
          .refine((r) => r.acao === "none" || (r.dest_pipeline_id && r.dest_stage_id), {
            message: "Escolha funil e etapa de destino.",
          }),
      )
      .length(LEAD_STAGES.length),
  })
  .strict();

export type ConfigDoFunil = z.infer<typeof configDoFunilSchema>;

/** Slug das etapas novas — calculado AQUI (o banco não tem `unaccent`) e único entre TODAS as do funil. */
export function comSlugs(config: ConfigDoFunil, slugsExistentes: string[]): unknown {
  const usados = [...slugsExistentes];
  return {
    ...config,
    stages: config.stages.map((e) => {
      if (e.id !== null) return e;
      const slug = slugDeNome(e.name.trim() || "etapa", usados);
      usados.push(slug);
      return { ...e, slug };
    }),
  };
}

/** Quem pode ler o erro do banco: `PT409`/`PT422`/`PT404` com `hint` de máquina. */
export function recusaDoBanco(
  erro: { code?: string; message?: string; hint?: string | null } | null,
): { status: 404 | 409 | 422; codigo: string; mensagem: string } | null {
  if (!erro) return null;
  const mapa: Record<string, 404 | 409 | 422> = { PT404: 404, PT409: 409, PT422: 422 };
  const status = erro.code ? mapa[erro.code] : undefined;
  if (status) {
    return { status, codigo: erro.hint || "recusa", mensagem: erro.message ?? "Recusado." };
  }
  if (erro.code === "22023" && (erro.message ?? "").includes("lost_reason")) {
    return {
      status: 422,
      codigo: "lost_reason_required",
      mensagem:
        "A etapa de destino é de perda e este funil exige motivo. Troque o destino ou desligue a exigência de motivo de perda do funil de destino.",
    };
  }
  if (erro.code === "23505") {
    return { status: 409, codigo: "conflito", mensagem: "Já existe uma etapa com esse nome ou identificador. Recarregue e tente de novo." };
  }
  return null;
}

export interface PipelineNormalizado {
  vocabulary_won: string;
  vocabulary_lost: string;
  won_reasons: string[];
  lost_reasons: Array<{ label: string; categoria: string | null }>;
  won_reason_required: boolean;
  lost_reason_required: boolean;
}

/** Vocabulário, motivos e exigências de um funil na forma ÚNICA que a tela, o GET e o PUT comparam. */
export function normalizarPipeline(row: {
  vocabulary: unknown;
  settings: unknown;
}): PipelineNormalizado {
  const vocab = (row.vocabulary ?? {}) as Record<string, unknown>;
  const settings = (row.settings ?? {}) as Record<string, unknown>;
  const perdas = Array.isArray(settings.lost_reasons) ? (settings.lost_reasons as unknown[]) : [];
  const ganhos = Array.isArray(settings.won_reasons) ? (settings.won_reasons as unknown[]) : [];
  return {
    vocabulary_won: typeof vocab.won === "string" && vocab.won ? vocab.won : "Ganho",
    vocabulary_lost: typeof vocab.lost === "string" && vocab.lost ? vocab.lost : "Perdido",
    won_reasons: ganhos.filter((v): v is string => typeof v === "string"),
    lost_reasons: perdas
      .map((m) =>
        typeof m === "string"
          ? { label: m, categoria: null as string | null }
          : typeof (m as { label?: unknown } | null)?.label === "string"
            ? {
                label: (m as { label: string }).label,
                categoria:
                  typeof (m as { categoria?: unknown }).categoria === "string"
                    ? (m as { categoria: string }).categoria
                    : null,
              }
            : null,
      )
      .filter((m): m is { label: string; categoria: string | null } => m !== null),
    won_reason_required: settings.won_reason_required === true,
    // Padrão = exigir: é o que o produto sempre fez com a perda (migration 0761).
    lost_reason_required: settings.lost_reason_required !== false,
  };
}

/** O que o PUT mandou para vocabulário/motivos/exigências é igual ao gravado? (Admin é quem pode mudar.) */
export function pipelineIgual(pedido: ConfigDoFunil["pipeline"], gravado: PipelineNormalizado): boolean {
  const pedidoPerdas = pedido.lost_reasons.map((m) =>
    typeof m === "string" ? { label: m, categoria: null } : { label: m.label, categoria: m.categoria },
  );
  return (
    pedido.vocabulary_won === gravado.vocabulary_won &&
    pedido.vocabulary_lost === gravado.vocabulary_lost &&
    pedido.won_reason_required === gravado.won_reason_required &&
    pedido.lost_reason_required === gravado.lost_reason_required &&
    JSON.stringify(pedido.won_reasons) === JSON.stringify(gravado.won_reasons) &&
    JSON.stringify(pedidoPerdas) === JSON.stringify(gravado.lost_reasons)
  );
}
