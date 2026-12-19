import type { PipelineVocabulary } from "./types";

/**
 * A NOMENCLATURA DO PRODUTO É UMA SÓ: o card do funil é um LEAD. Não é negócio,
 * oportunidade, pedido nem cliente. Por isso `lead` e `deal` não se renomeiam
 * por funil: o que o banco guardou (o funil semeado de e-commerce trazia
 * "Cliente" e "Pedido") é ignorado aqui. Só o rótulo de ganho e de perda pode
 * variar por funil.
 */
const DEFAULTS: Required<PipelineVocabulary> = {
  lead: "Lead",
  deal: "Lead",
  won: "Ganho",
  lost: "Perdido",
};

export function resolveVocabulary(
  v: PipelineVocabulary | null | undefined,
): Required<PipelineVocabulary> {
  return { ...DEFAULTS, won: v?.won?.trim() || DEFAULTS.won, lost: v?.lost?.trim() || DEFAULTS.lost };
}
