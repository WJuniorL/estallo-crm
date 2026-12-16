/**
 * O roteiro de atendimento como DOCUMENTO: uma lista de passos em ordem e as
 * configurações do roteiro. Sem grafo: o atendimento sempre foi uma linha reta
 * (gatilho → perguntas/skills → fim), e a lista é o que o editor mostra.
 *
 * Mora em `service_script_versions.definition` (versão publicada, imutável) e em
 * `service_scripts.draft` (rascunho). Um único schema valida as duas pontas.
 */
import { z } from "zod";

export const TIPOS_DE_CAMPO = ["text", "number", "date", "boolean", "select", "cpf"] as const;
export type TipoDeCampo = (typeof TIPOS_DE_CAMPO)[number];

export const STATUS_DO_ROTEIRO = ["draft", "active", "disabled"] as const;
export type StatusDoRoteiro = (typeof STATUS_DO_ROTEIRO)[number];

export const STATUS_DA_EXECUCAO = ["collecting", "completed", "cancelled"] as const;
export type StatusDaExecucao = (typeof STATUS_DA_EXECUCAO)[number];

const idDoPasso = z.string().min(1).max(40);

/** Uma pergunta: o CAMPO que precisa ser preenchido (o agente faz a pergunta no turno). */
export const perguntaSchema = z
  .strictObject({
    id: idDoPasso,
    tipo: z.literal("pergunta"),
    key: z
      .string()
      .min(1)
      .max(60)
      .regex(/^[a-z][a-z0-9_]*$/, "Use letras minúsculas, números e underscore"),
    label: z.string().min(1).max(80),
    type: z.enum(TIPOS_DE_CAMPO).default("text"),
    required: z.boolean().default(true),
    /** `true`: uma nova informação do cliente sobrescreve a anterior. `false`: o primeiro valor trava. */
    permite_correcao: z.boolean().default(true),
    options: z.array(z.string().min(1).max(80)).max(20).optional(),
    /** Texto sugerido; o agente pode reescrever. */
    question: z.string().max(400).optional(),
  })
  .refine((c) => c.type !== "select" || (c.options?.length ?? 0) > 0, {
    message: 'tipo "select" exige ao menos uma opção',
    path: ["options"],
  });
export type Pergunta = z.infer<typeof perguntaSchema>;

/** Uma skill instalada, puxada em paralelo às perguntas. O nome é conferido na execução. */
export const skillSchema = z.strictObject({
  id: idDoPasso,
  tipo: z.literal("skill"),
  skill_name: z.string().min(1).max(80),
});
export type PassoSkill = z.infer<typeof skillSchema>;

export const passoSchema = z.union([perguntaSchema, skillSchema]);
export type Passo = Pergunta | PassoSkill;

/** O que acontece ao concluir. */
export const aoFinalizarSchema = z.discriminatedUnion("tipo", [
  z.strictObject({ tipo: z.literal("nada") }),
  z.strictObject({ tipo: z.literal("ia"), prompt: z.string().max(1000).optional() }),
  z.strictObject({ tipo: z.literal("skill"), skill_name: z.string().min(1).max(80) }),
  /** Encadeia: ao concluir, começa OUTRO roteiro (`fluxo` = id do roteiro). */
  z.strictObject({ tipo: z.literal("proximo_fluxo"), fluxo: z.string().min(1).max(80) }),
]);
export type AoFinalizar = z.infer<typeof aoFinalizarSchema>;

export const MAX_PASSOS = 100;
export const MAX_TENTATIVAS_PADRAO = 3;
export const EXPIRA_EM_HORAS_PADRAO = 72;

export const roteiroSchema = z.strictObject({
  passos: z.array(passoSchema).max(MAX_PASSOS),
  ao_finalizar: aoFinalizarSchema.optional(),
  /** Vezes que uma pergunta pode ficar sem resposta antes de ser encerrada. */
  max_tentativas_pergunta: z.number().int().min(1).max(10).default(MAX_TENTATIVAS_PADRAO),
  /** Palavras que LIGAM o roteiro quando a mensagem do cliente as contém. */
  gatilhos: z.array(z.string().min(1).max(60)).max(30).optional(),
  /** Horas sem mensagem do cliente até o roteiro em andamento expirar. */
  expira_em_horas: z.number().int().min(1).max(720).optional(),
  /** Pode recomeçar para quem já o concluiu. */
  pode_recomecar: z.boolean().optional(),
});
export type Roteiro = z.infer<typeof roteiroSchema>;

export const ROTEIRO_VAZIO: Roteiro = { passos: [], max_tentativas_pergunta: MAX_TENTATIVAS_PADRAO };

export interface ErroDeRoteiro {
  passo_id: string | null;
  code: string;
  message: string;
}

/**
 * O que o rascunho precisa para ser publicado: ao menos uma pergunta, cada
 * pergunta grava um campo diferente, e o encadeamento não volta a si mesmo
 * (A → B → A faria o cliente responder as mesmas perguntas sem fim).
 * `encadeamentos`: dos OUTROS roteiros ativos, para onde cada um encadeia.
 */
export function validarParaPublicar(
  roteiro: Roteiro,
  contexto: {
    roteiroId: string;
    encadeamentos: ReadonlyMap<string, { nome: string; proximo: string | null }>;
  },
): ErroDeRoteiro[] {
  const erros: ErroDeRoteiro[] = [];
  if (!roteiro.passos.some((p) => p.tipo === "pergunta")) {
    erros.push({ passo_id: null, code: "sem_pergunta", message: "Inclua ao menos uma pergunta." });
  }
  const ids = new Set<string>();
  const chaves = new Set<string>();
  for (const p of roteiro.passos) {
    if (ids.has(p.id)) {
      erros.push({ passo_id: p.id, code: "passo_repetido", message: "Dois passos com o mesmo identificador." });
    }
    ids.add(p.id);
    if (p.tipo !== "pergunta") continue;
    if (chaves.has(p.key)) {
      erros.push({
        passo_id: p.id,
        code: "campo_repetido",
        message: `O campo "${p.key}" já é perguntado em outro passo — cada pergunta grava um campo diferente.`,
      });
    }
    chaves.add(p.key);
  }

  const fim = roteiro.ao_finalizar;
  if (fim?.tipo === "proximo_fluxo") {
    const visitados = new Set<string>();
    const caminho: string[] = [];
    let atual: string | null = fim.fluxo;
    while (atual !== null && !visitados.has(atual)) {
      if (atual === contexto.roteiroId) {
        erros.push({
          passo_id: null,
          code: "roteiro_em_ciclo",
          message: `O "ao concluir" volta a este roteiro pela cadeia (${["este roteiro", ...caminho].join(" → ")}) — o cliente responderia as mesmas perguntas sem fim. Escolha outro roteiro ou "Nada".`,
        });
        break;
      }
      visitados.add(atual);
      const outro = contexto.encadeamentos.get(atual);
      if (outro === undefined) break;
      caminho.push(outro.nome);
      atual = outro.proximo;
    }
  }
  return erros;
}
