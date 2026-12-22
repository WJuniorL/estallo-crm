import { describe, expect, it } from "vitest";

import {
  chanceEmNumero,
  janelaEmHoras,
  moverEtapa,
  montarPayload,
  mudou,
  rascunhoDe,
  regrasQueApontamPara,
  reposicionar,
  semRegrasPara,
  validarRascunho,
  type ConfigLida,
  type EtapaLida,
} from "./_estado";

const F = "f0000000-0000-4000-8000-000000000001";
const F2 = "f0000000-0000-4000-8000-000000000002";
const etapa = (id: string, name: string, over: Partial<EtapaLida> = {}): EtapaLida => ({
  id,
  name,
  slug: name.toLowerCase(),
  color: "#2563eb",
  is_won: false,
  is_lost: false,
  is_archived: false,
  win_probability: null,
  expected_duration_hours: null,
  avisar_na_central: false,
  leads: 0,
  last_change_actor_kind: null,
  last_change_at: null,
  ...over,
});
const config = (): ConfigLida => ({
  revision: "rev1",
  pipeline: {
    id: F,
    name: "Vendas",
    slug: "vendas",
    is_default: true,
    is_client_pipeline: false,
    is_archived: false,
    vocabulary_won: "Ganho",
    vocabulary_lost: "Perdido",
    won_reasons: [],
    lost_reasons: [],
    won_reason_required: false,
    lost_reason_required: true,
  },
  stages: [
    etapa("a", "Novo", { leads: 4 }),
    etapa("b", "Proposta"),
    etapa("c", "Fechado", { is_won: true }),
    etapa("d", "Perdido", { is_lost: true }),
  ],
  rules: [],
  externas: [],
});
const semOutrosFunis = () => null;

describe("rascunhoDe", () => {
  it("espelha o servidor e tem sempre as sete regras, todas em «não mover» por padrão", () => {
    const r = rascunhoDe(config());
    expect(r.etapas.map((e) => e.key)).toEqual(["a", "b", "c", "d"]);
    expect(r.regras).toHaveLength(7);
    expect(r.regras.every((g) => g.acao === "none")).toBe(true);
  });

  it("a janela em horas vira dias + horas e volta igual", () => {
    const c = config();
    c.stages[1]!.expected_duration_hours = 50;
    const r = rascunhoDe(c);
    expect(r.etapas[1]).toMatchObject({ dias: "2", horas: "2" });
    expect(janelaEmHoras(r.etapas[1]!)).toBe(50);
  });

  it("«mudou» não acusa diferença num rascunho recém-nascido", () => {
    expect(mudou(rascunhoDe(config()), rascunhoDe(config()))).toBe(false);
  });
});

describe("campos numéricos — vazio é «não definido», zero é zero", () => {
  it("chance", () => {
    expect(chanceEmNumero({ chance: "" })).toBeNull();
    expect(chanceEmNumero({ chance: "0" })).toBe(0);
    expect(chanceEmNumero({ chance: "35%" })).toBe(35);
    expect(chanceEmNumero({ chance: "101" })).toBeNaN();
    expect(chanceEmNumero({ chance: "1.5" })).toBeNaN();
  });
  it("janela do esfriando", () => {
    expect(janelaEmHoras({ dias: "", horas: "" })).toBeNull();
    expect(janelaEmHoras({ dias: "", horas: "12" })).toBe(12);
    expect(janelaEmHoras({ dias: "1", horas: "" })).toBe(24);
    expect(janelaEmHoras({ dias: "0", horas: "0" })).toBeNaN();
    expect(janelaEmHoras({ dias: "0", horas: "24" })).toBeNaN();
    expect(janelaEmHoras({ dias: "366", horas: "0" })).toBeNaN();
  });
});

describe("validarRascunho", () => {
  it("rascunho íntegro passa", () => {
    expect(validarRascunho(rascunhoDe(config()), semOutrosFunis, F)).toBeNull();
  });

  it("nome vazio ou repetido leva à aba e à etapa certas", () => {
    const r = rascunhoDe(config());
    r.etapas[1]!.name = "  ";
    expect(validarRascunho(r, semOutrosFunis, F)).toMatchObject({ aba: "etapas", etapaKey: "b" });
    r.etapas[1]!.name = "novo";
    expect(validarRascunho(r, semOutrosFunis, F)).toMatchObject({ aba: "etapas", etapaKey: "b", mensagem: expect.stringContaining("Já existe") });
  });

  it("sem exatamente uma etapa de ganho e uma de perda ativas, recusa", () => {
    const r = rascunhoDe(config());
    r.etapas[2]!.archived = true;
    expect(validarRascunho(r, semOutrosFunis, F)).toMatchObject({ aba: "etapas", campo: "etapas-lista" });
  });

  it("regra que move precisa de funil e de etapa de destino ativa", () => {
    const r = rascunhoDe(config());
    r.regras[1] = { ...r.regras[1]!, acao: "move" };
    expect(validarRascunho(r, semOutrosFunis, F)).toMatchObject({ aba: "movimentacao", mensagem: "Escolha o funil de destino." });
    r.regras[1] = { ...r.regras[1]!, destPipelineId: F2, destStageKey: "z" };
    expect(validarRascunho(r, () => [{ key: "z", archived: true }], F)).toMatchObject({ mensagem: "Escolha a etapa de destino." });
    expect(validarRascunho(r, () => [{ key: "z", archived: false }], F)).toBeNull();
    // etapas do outro funil ainda não lidas (regra herdada do servidor): não reprova, o servidor confere
    expect(validarRascunho(r, semOutrosFunis, F)).toBeNull();
  });

  it("destino no próprio funil usa as etapas do RASCUNHO (inclusive as novas)", () => {
    const r = rascunhoDe(config());
    r.etapas.push({ ...r.etapas[1]!, key: "novo-1", id: null, name: "Nova" });
    r.regras[2] = { ...r.regras[2]!, acao: "copy", destPipelineId: F, destStageKey: "novo-1" };
    expect(validarRascunho(r, semOutrosFunis, F)).toBeNull();
  });

  it("motivo vazio ou repetido (ignorando caixa) é recusado, na aba de ganho e perda", () => {
    const r = rascunhoDe(config());
    r.lost_reasons = [{ label: "Preço", categoria: null }, { label: "preço", categoria: null }];
    expect(validarRascunho(r, semOutrosFunis, F)).toMatchObject({ aba: "ganho-perda", campo: "motivos-perda" });
    r.lost_reasons = [];
    r.won_reasons = ["Indicação", ""];
    expect(validarRascunho(r, semOutrosFunis, F)).toMatchObject({ aba: "ganho-perda", campo: "motivos-ganho" });
  });

  it("arquivar etapa COM leads exige destino da transferência", () => {
    const r = rascunhoDe(config());
    r.etapas[0]!.archived = true;
    expect(validarRascunho(r, semOutrosFunis, F)).toMatchObject({ aba: "etapas", etapaKey: "a" });
    r.transferencias = [{ stageKey: "a", destPipelineId: F, destStageKey: "b" }];
    expect(validarRascunho(r, semOutrosFunis, F)).toBeNull();
  });

  it("etapa vazia arquivada não pede transferência", () => {
    const r = rascunhoDe(config());
    r.etapas[1]!.archived = true;
    expect(validarRascunho(r, semOutrosFunis, F)).toBeNull();
  });
});

describe("montarPayload", () => {
  it("etapa nova vai por temp_id; excluída sai de stages e entra em deletes", () => {
    const r = rascunhoDe(config());
    r.etapas.push({ ...r.etapas[1]!, key: "novo-1", id: null, name: "Nova" });
    r.etapas[1]!.archived = false;
    r.exclusoes = ["b"];
    const p = montarPayload(r, "rev1", F);
    expect(p.expected_revision).toBe("rev1");
    expect(p.deletes).toEqual([{ stage_id: "b" }]);
    expect(p.stages.map((s) => s.id)).toEqual(["a", "c", "d", null]);
    expect(p.stages.at(-1)).toMatchObject({ temp_id: "novo-1", name: "Nova" });
  });

  it("etapa de ganho/perda não leva chance", () => {
    const r = rascunhoDe(config());
    r.etapas[2]!.chance = "90";
    expect(montarPayload(r, "r", F).stages[2]!.win_probability).toBeNull();
  });

  it("transferência carrega a contagem que a tela viu (o banco recusa se mudou)", () => {
    const r = rascunhoDe(config());
    r.etapas[0]!.archived = true;
    r.transferencias = [{ stageKey: "a", destPipelineId: F2, destStageKey: "z" }];
    expect(montarPayload(r, "r", F).moves).toEqual([
      { stage_id: "a", dest_pipeline_id: F2, dest_stage_id: "z", expected_leads: 4 },
    ]);
  });

  it("regra «não mover» não carrega destino; regra sem funil usa o funil atual", () => {
    const r = rascunhoDe(config());
    r.regras[0] = { ...r.regras[0]!, acao: "move", destPipelineId: "", destStageKey: "b" };
    const p = montarPayload(r, "r", F);
    expect(p.rules[0]).toMatchObject({ acao: "move", dest_pipeline_id: F, dest_stage_id: "b" });
    expect(p.rules[1]).toMatchObject({ acao: "none", dest_pipeline_id: null, dest_stage_id: null });
  });

  it("motivo de perda com origem vai como objeto; sem origem, como texto", () => {
    const r = rascunhoDe(config());
    r.lost_reasons = [{ label: " Preço ", categoria: "price" }, { label: "Outro", categoria: null }];
    expect(montarPayload(r, "r", F).pipeline.lost_reasons).toEqual([{ label: "Preço", categoria: "price" }, "Outro"]);
  });
});

describe("regras que apontam para uma etapa que sai", () => {
  it("viram «não mover» ao arquivar", () => {
    const r = rascunhoDe(config());
    r.regras[0] = { ...r.regras[0]!, acao: "move", destPipelineId: F, destStageKey: "b" };
    r.regras[1] = { ...r.regras[1]!, acao: "copy", destPipelineId: F2, destStageKey: "b" };
    expect(regrasQueApontamPara(r, F, "b")).toHaveLength(1);
    const limpo = semRegrasPara(r, F, "b");
    expect(limpo.regras[0]).toMatchObject({ acao: "none", destStageKey: "" });
    expect(limpo.regras[1]!.acao).toBe("copy"); // outro funil, outra etapa «b»: não é esta
  });
});

describe("ordem das etapas", () => {
  it("mover uma casa só anda entre as ativas", () => {
    const r = rascunhoDe(config());
    r.etapas[1]!.archived = true;
    const sobe = moverEtapa(r, "c", -1);
    expect(sobe.etapas.map((e) => e.key)).toEqual(["c", "a", "b", "d"]); // a arquivada (b) fica onde está
    expect(moverEtapa(r, "a", -1)).toBe(r);
    expect(moverEtapa(r, "d", 1)).toBe(r);
  });

  it("arrastar coloca a etapa na posição do alvo, nos dois sentidos", () => {
    const r = rascunhoDe(config());
    expect(reposicionar(r, "a", "c").etapas.map((e) => e.key)).toEqual(["b", "c", "a", "d"]);
    expect(reposicionar(r, "d", "a").etapas.map((e) => e.key)).toEqual(["d", "a", "b", "c"]);
    expect(reposicionar(r, "a", "a")).toBe(r);
  });
});
