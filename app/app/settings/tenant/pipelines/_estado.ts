import { LEAD_STAGES, type LeadStage } from "@/lib/agent-engine/agent/lead-state";
import type { ConfigDoFunil, AcaoDaRegra } from "@/lib/pipelines/config-do-funil";

/**
 * O RASCUNHO da tela de configuração do funil — tudo o que "Salvar alterações" grava de uma vez.
 *
 * ⚠️ O estado local NUNCA é a fonte de verdade: ele nasce da leitura do servidor (`ConfigLida`) e
 * volta a ela ao descartar ou depois de salvar. Etapas novas têm chave temporária (`novo-N`); as
 * existentes usam o próprio id, e é por id que regras e transferências apontam — renomear ou
 * reordenar não muda nenhum vínculo.
 */

export interface EtapaLida {
  id: string;
  name: string;
  slug: string;
  color: string | null;
  is_won: boolean;
  is_lost: boolean;
  is_archived: boolean;
  win_probability: number | null;
  expected_duration_hours: number | null;
  avisar_na_central: boolean;
  leads: number;
  last_change_actor_kind: string | null;
  last_change_at: string | null;
}

export interface ExternaLida {
  stage_id: string;
  pipeline_id: string;
  pipeline_name: string;
  momento: string;
}

export interface RegraLida {
  momento: LeadStage;
  acao: AcaoDaRegra;
  dest_pipeline_id: string | null;
  dest_stage_id: string | null;
}

export interface MotivoDePerda {
  label: string;
  categoria: string | null;
}

export interface FunilLido {
  id: string;
  name: string;
  slug: string;
  is_default: boolean;
  is_client_pipeline: boolean;
  is_archived: boolean;
  vocabulary_won: string;
  vocabulary_lost: string;
  won_reasons: string[];
  lost_reasons: MotivoDePerda[];
  won_reason_required: boolean;
  lost_reason_required: boolean;
}

export interface ConfigLida {
  revision: string;
  pipeline: FunilLido;
  stages: EtapaLida[];
  rules: RegraLida[];
  externas: ExternaLida[];
}

/** Uma etapa no rascunho. Campos numéricos são texto: o campo vazio é "não definido", e zero é zero. */
export interface EtapaRascunho {
  /** id real, ou `novo-N` para etapa ainda não gravada. */
  key: string;
  id: string | null;
  name: string;
  color: string;
  chance: string;
  dias: string;
  horas: string;
  avisar: boolean;
  is_won: boolean;
  is_lost: boolean;
  archived: boolean;
  /** Leads que a etapa tem NO SERVIDOR (para transferir ao arquivar/excluir). */
  leads: number;
  autoria: string | null;
  autoriaEm: string | null;
}

export interface TransferenciaRascunho {
  stageKey: string;
  destPipelineId: string;
  destStageKey: string;
}

export interface RegraRascunho {
  momento: LeadStage;
  acao: AcaoDaRegra;
  destPipelineId: string;
  destStageKey: string;
}

export interface Rascunho {
  etapas: EtapaRascunho[];
  /** Etapas a excluir de vez (ids reais). */
  exclusoes: string[];
  transferencias: TransferenciaRascunho[];
  vocabulary_won: string;
  vocabulary_lost: string;
  won_reasons: string[];
  lost_reasons: MotivoDePerda[];
  won_reason_required: boolean;
  lost_reason_required: boolean;
  regras: RegraRascunho[];
}

/** A cor de uma etapa sem cor gravada — o quadro a pinta de cinza (`color` null). */
export const COR_PADRAO = "#64748b";

export function rascunhoDe(c: ConfigLida): Rascunho {
  return {
    etapas: c.stages.map((e) => ({
      key: e.id,
      id: e.id,
      name: e.name,
      color: e.color ?? COR_PADRAO,
      chance: e.win_probability === null ? "" : String(e.win_probability),
      dias: e.expected_duration_hours === null ? "" : String(Math.floor(e.expected_duration_hours / 24)),
      horas: e.expected_duration_hours === null ? "" : String(e.expected_duration_hours % 24),
      avisar: e.avisar_na_central,
      is_won: e.is_won,
      is_lost: e.is_lost,
      archived: e.is_archived,
      leads: e.leads,
      autoria: e.last_change_actor_kind,
      autoriaEm: e.last_change_at,
    })),
    exclusoes: [],
    transferencias: [],
    vocabulary_won: c.pipeline.vocabulary_won,
    vocabulary_lost: c.pipeline.vocabulary_lost,
    won_reasons: [...c.pipeline.won_reasons],
    lost_reasons: c.pipeline.lost_reasons.map((m) => ({ ...m })),
    won_reason_required: c.pipeline.won_reason_required,
    lost_reason_required: c.pipeline.lost_reason_required,
    regras: LEAD_STAGES.map((momento) => {
      const r = c.rules.find((x) => x.momento === momento);
      return {
        momento,
        acao: r?.acao ?? "none",
        destPipelineId: r?.dest_pipeline_id ?? "",
        destStageKey: r?.dest_stage_id ?? "",
      };
    }),
  };
}

export const mudou = (a: Rascunho, b: Rascunho) => JSON.stringify(a) !== JSON.stringify(b);

export const ativas = (r: Rascunho) => r.etapas.filter((e) => !e.archived);
export const arquivadas = (r: Rascunho) => r.etapas.filter((e) => e.archived);

/** Horas totais da janela do esfriando; `null` = vazio (padrão de 24 h); `NaN` = inválido. */
export function janelaEmHoras(e: Pick<EtapaRascunho, "dias" | "horas">): number | null {
  const d = e.dias.trim();
  const h = e.horas.trim();
  if (d === "" && h === "") return null;
  const dias = d === "" ? 0 : Number(d);
  const horas = h === "" ? 0 : Number(h);
  if (!Number.isInteger(dias) || !Number.isInteger(horas) || dias < 0 || horas < 0 || horas > 23) return NaN;
  const total = dias * 24 + horas;
  return total < 1 || total > 8760 ? NaN : total;
}

export function chanceEmNumero(e: Pick<EtapaRascunho, "chance">): number | null {
  const c = e.chance.trim().replace(/%$/, "");
  if (c === "") return null;
  const n = Number(c);
  return Number.isInteger(n) && n >= 0 && n <= 100 ? n : NaN;
}

export type AbaDaConfig = "etapas" | "movimentacao" | "ganho-perda" | "campos";

export interface ErroDeValidacao {
  aba: AbaDaConfig;
  /** id do elemento que recebe o foco. */
  campo: string;
  mensagem: string;
  /** Etapa a selecionar na aba Etapas, quando o erro é dela. */
  etapaKey?: string;
}

export const idDoCampoDaEtapa = (key: string, campo: string) => `etapa-${campo}-${key}`;
export const idDoCampoDaRegra = (momento: string, campo: string) => `regra-${campo}-${momento}`;

/** Valida o rascunho inteiro antes de gravar; devolve o PRIMEIRO problema, com a aba e o campo. */
export function validarRascunho(
  r: Rascunho,
  etapasDoFunil: (funilId: string) => Array<{ key: string; archived: boolean }> | null,
  funilAtualId: string,
): ErroDeValidacao | null {
  const nomes = new Set<string>();
  for (const e of ativas(r)) {
    const nome = e.name.trim();
    if (!nome) {
      return { aba: "etapas", campo: idDoCampoDaEtapa(e.key, "nome"), mensagem: "Dê um nome à etapa.", etapaKey: e.key };
    }
    if (nomes.has(nome.toLowerCase())) {
      return { aba: "etapas", campo: idDoCampoDaEtapa(e.key, "nome"), mensagem: `Já existe uma etapa chamada «${nome}».`, etapaKey: e.key };
    }
    nomes.add(nome.toLowerCase());
    if (Number.isNaN(chanceEmNumero(e))) {
      return { aba: "etapas", campo: idDoCampoDaEtapa(e.key, "chance"), mensagem: "A chance de fechamento vai de 0 a 100.", etapaKey: e.key };
    }
    if (Number.isNaN(janelaEmHoras(e))) {
      return { aba: "etapas", campo: idDoCampoDaEtapa(e.key, "dias"), mensagem: "A janela do esfriando vai de 1 hora a 365 dias (horas de 0 a 23).", etapaKey: e.key };
    }
  }
  if (ativas(r).filter((e) => e.is_won).length !== 1 || ativas(r).filter((e) => e.is_lost).length !== 1) {
    return { aba: "etapas", campo: "etapas-lista", mensagem: "Cada funil precisa de uma etapa de ganho e uma de perda." };
  }
  for (const regra of r.regras) {
    if (regra.acao === "none") continue;
    const campoFunil = idDoCampoDaRegra(regra.momento, "funil");
    const campoEtapa = idDoCampoDaRegra(regra.momento, "etapa");
    if (!regra.destPipelineId) {
      return { aba: "movimentacao", campo: campoFunil, mensagem: "Escolha o funil de destino." };
    }
    const etapas =
      regra.destPipelineId === funilAtualId
        ? ativas(r).map((e) => ({ key: e.key, archived: false }))
        : etapasDoFunil(regra.destPipelineId);
    // `etapas === null`: as etapas do outro funil ainda não foram lidas (regra herdada do servidor, nunca
    // aberta nesta sessão). Não dá para conferir aqui — e quem confere é o servidor, que recusa destino inválido.
    if (!regra.destStageKey || (etapas && !etapas.some((e) => e.key === regra.destStageKey && !e.archived))) {
      return { aba: "movimentacao", campo: campoEtapa, mensagem: "Escolha a etapa de destino." };
    }
  }
  const vistos = new Set<string>();
  for (const m of r.lost_reasons) {
    const k = m.label.trim().toLowerCase();
    if (!k || vistos.has(k)) return { aba: "ganho-perda", campo: "motivos-perda", mensagem: "Há motivo de perda vazio ou repetido." };
    vistos.add(k);
  }
  const vistosGanho = new Set<string>();
  for (const m of r.won_reasons) {
    const k = m.trim().toLowerCase();
    if (!k || vistosGanho.has(k)) return { aba: "ganho-perda", campo: "motivos-ganho", mensagem: "Há motivo de ganho vazio ou repetido." };
    vistosGanho.add(k);
  }
  if (!r.vocabulary_won.trim() || !r.vocabulary_lost.trim()) {
    return { aba: "ganho-perda", campo: "vocabulario-ganho", mensagem: "Dê um nome às etapas de ganho e de perda." };
  }
  // Etapa arquivada/excluída com leads precisa de destino na transferência.
  for (const e of r.etapas) {
    const sai = (e.archived && e.id) || (e.id && r.exclusoes.includes(e.id));
    if (!sai || e.leads === 0) continue;
    const t = r.transferencias.find((x) => x.stageKey === e.key);
    if (!t || !t.destPipelineId || !t.destStageKey) {
      return { aba: "etapas", campo: "etapas-lista", mensagem: `Escolha para onde vão os leads de «${e.name}».`, etapaKey: e.key };
    }
  }
  return null;
}

/** O rascunho no corpo do PUT. A regra e a transferência apontam por id; etapa nova vai por `temp_id`. */
export function montarPayload(r: Rascunho, revision: string, funilAtualId: string): ConfigDoFunil {
  const todas = r.etapas;
  return {
    expected_revision: revision,
    stages: todas
      .filter((e) => !(e.id && r.exclusoes.includes(e.id)))
      .map((e) => ({
        id: e.id,
        ...(e.id ? {} : { temp_id: e.key }),
        name: e.name.trim(),
        color: e.color || null,
        win_probability: e.is_won || e.is_lost ? null : (chanceEmNumero(e) as number | null),
        expected_duration_hours: janelaEmHoras(e) as number | null,
        avisar_na_central: e.avisar,
        is_won: e.is_won,
        is_lost: e.is_lost,
        archived: e.archived,
      })),
    deletes: r.exclusoes.map((stage_id) => ({ stage_id })),
    moves: r.transferencias
      .map((t) => ({ t, e: todas.find((x) => x.key === t.stageKey) }))
      .filter(({ e }) => e?.id && (e.archived || r.exclusoes.includes(e.id)) && e.leads > 0)
      .map(({ t, e }) => ({
        stage_id: e!.id as string,
        dest_pipeline_id: t.destPipelineId,
        dest_stage_id: t.destStageKey,
        expected_leads: e!.leads,
      })),
    pipeline: {
      vocabulary_won: r.vocabulary_won.trim(),
      vocabulary_lost: r.vocabulary_lost.trim(),
      won_reasons: r.won_reasons.map((m) => m.trim()),
      lost_reasons: r.lost_reasons.map((m) =>
        m.categoria ? { label: m.label.trim(), categoria: m.categoria } : m.label.trim(),
      ),
      won_reason_required: r.won_reason_required,
      lost_reason_required: r.lost_reason_required,
    },
    rules: r.regras.map((g) => ({
      momento: g.momento,
      acao: g.acao,
      dest_pipeline_id: g.acao === "none" ? null : g.destPipelineId || funilAtualId,
      dest_stage_id: g.acao === "none" ? null : g.destStageKey,
    })),
  };
}

/** Rotina de arquivar/excluir: as regras do PRÓPRIO funil que apontam para a etapa passam a «Não mover». */
export function regrasQueApontamPara(r: Rascunho, funilAtualId: string, stageKey: string): RegraRascunho[] {
  return r.regras.filter(
    (g) => g.acao !== "none" && (g.destPipelineId || funilAtualId) === funilAtualId && g.destStageKey === stageKey,
  );
}

export function semRegrasPara(r: Rascunho, funilAtualId: string, stageKey: string): Rascunho {
  return {
    ...r,
    regras: r.regras.map((g) =>
      regrasQueApontamPara(r, funilAtualId, stageKey).includes(g)
        ? { ...g, acao: "none", destPipelineId: "", destStageKey: "" }
        : g,
    ),
  };
}

/** Move a etapa `key` uma casa dentro das ATIVAS (arquivadas ficam onde estão). */
export function moverEtapa(r: Rascunho, key: string, delta: number): Rascunho {
  const ids = ativas(r).map((e) => e.key);
  const de = ids.indexOf(key);
  const para = de + delta;
  if (de < 0 || para < 0 || para >= ids.length) return r;
  return reposicionar(r, key, ids[para]!);
}

/** Coloca `key` na posição de `alvoKey` (arrastar e soltar). */
export function reposicionar(r: Rascunho, key: string, alvoKey: string): Rascunho {
  if (key === alvoKey) return r;
  const etapas = [...r.etapas];
  const de = etapas.findIndex((e) => e.key === key);
  const [item] = etapas.splice(de, 1);
  const para = etapas.findIndex((e) => e.key === alvoKey);
  const original = r.etapas.findIndex((e) => e.key === alvoKey);
  etapas.splice(de < original ? para + 1 : para, 0, item!);
  return { ...r, etapas };
}

export interface FunilDaLista {
  id: string;
  name: string;
  is_archived: boolean;
  is_default: boolean;
  is_client_pipeline: boolean;
  etapas: number;
}

/** O que cada aba recebe da tela. */
export interface Contexto {
  r: Rascunho;
  setR: (f: (r: Rascunho) => Rascunho) => void;
  config: ConfigLida;
  funilId: string;
  funis: FunilDaLista[];
  /** Vocabulário, motivos e exigências são de admin (a rota recusa o resto). */
  podeEditarConfig: boolean;
}

/** Uma etapa como destino: de qualquer funil, já na forma que o Combobox usa. */
export interface DestinoDeEtapa {
  key: string;
  name: string;
  color: string | null;
  is_won: boolean;
  is_lost: boolean;
}
