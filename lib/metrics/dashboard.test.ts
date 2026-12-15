import { describe, expect, it } from "vitest";

import {
  curva,
  diferenca,
  duracao,
  janelasDoPeriodo,
  montarCsv,
  nomeDeArquivo,
  periodoAnterior,
  razao,
  relevancia,
  serieDiaria,
  temHistorico,
  tetoDoEixo,
} from "./dashboard";

const FUSO = "America/Bahia";
const iso = (j: ReturnType<typeof janelasDoPeriodo>) =>
  Object.fromEntries(Object.entries(j).map(([k, v]) => [k, v.toISOString()]));

describe("período e comparação", () => {
  it("período que termina hoje corta o anterior no mesmo horário", () => {
    const agora = new Date("2026-12-15T14:00:00Z"); // 11h na Bahia
    expect(iso(janelasDoPeriodo("2026-12-09", "2026-12-15", FUSO, agora))).toEqual({
      from: "2026-12-09T03:00:00.000Z",
      to: "2026-12-15T14:00:00.000Z",
      prevFrom: "2026-12-02T03:00:00.000Z",
      prevTo: "2026-12-08T14:00:00.000Z",
    });
  });

  it("período fechado compara dias inteiros e encosta no atual", () => {
    const j = iso(
      janelasDoPeriodo("2026-11-01", "2026-11-30", FUSO, new Date("2026-12-15T14:00:00Z")),
    );
    expect(j.to).toBe("2026-12-01T03:00:00.000Z");
    expect(j.prevTo).toBe(j.from);
    expect(periodoAnterior("2026-11-01", "2026-11-30")).toEqual({
      de: "2026-10-02",
      ate: "2026-10-31",
    });
  });

  it("às 23h na Bahia ainda é hoje, mesmo com o UTC em amanhã", () => {
    const agora = new Date("2026-12-16T02:00:00Z");
    expect(janelasDoPeriodo("2026-12-15", "2026-12-15", FUSO, agora).to).toEqual(agora);
  });

  it("sem histórico completo não há comparação", () => {
    expect(temHistorico("2026-12-09", "2026-12-15", "2026-12-02T15:00:00Z", FUSO)).toBe(true);
    expect(temHistorico("2026-12-09", "2026-12-15", "2026-12-03T15:00:00Z", FUSO)).toBe(false);
    expect(temHistorico("2026-12-09", "2026-12-15", null, FUSO)).toBe(false);
  });

  it("variação: percentual, pontos, base zero e métrica em que menos é melhor", () => {
    expect(diferenca(150, 100)).toEqual({ tipo: "variou", valor: 50, melhorou: true });
    expect(diferenca(40, 50, { pontos: true })).toEqual({
      tipo: "variou",
      valor: -10,
      melhorou: false,
    });
    expect(diferenca(5, 10, { menorMelhor: true })).toMatchObject({ melhorou: true });
    expect(diferenca(3, 0)).toEqual({ tipo: "sem_base" });
    expect(diferenca(0, 0)).toEqual({ tipo: "sem_variacao" });
    expect(diferenca(null, 10)).toEqual({ tipo: "sem_comparacao" });
    expect(razao(0, 0)).toBeNull();
  });

  it("dia sem registro vira zero na série", () => {
    expect(
      serieDiaria([{ dia: "2026-12-02", n: 4 }], "2026-12-01", "2026-12-03", (l) => l.n).map(
        (p) => p.valor,
      ),
    ).toEqual([0, 4, 0]);
  });

  it("duração", () => {
    expect([0, 0.5, 8, 65, 1500, null, -1].map(duracao)).toEqual([
      "0 min",
      "30 s",
      "8 min",
      "1 h 5 min",
      "1 d 1 h",
      null,
      null,
    ]);
  });
});

describe("gráfico", () => {
  it("teto do eixo", () => {
    expect(tetoDoEixo([], false)).toBe(4);
    expect(tetoDoEixo([], true)).toBe(4); // sem venda, o eixo não repete "1, 1, 1"
    expect(tetoDoEixo([13], false)).toBe(16);
    expect(tetoDoEixo([12_300], true)).toBe(15_000);
  });
  it("platô não ganha ondulação, e um ponto só não quebra", () => {
    expect(
      curva([
        { x: 0, y: 5 },
        { x: 3, y: 5 },
      ]),
    ).toBe("M0,5 C1,5 2,5 3,5");
    expect(curva([{ x: 1, y: 2 }])).toBe("M1,2");
    expect(curva([])).toBe("");
  });
});

describe("busca dos filtros", () => {
  it("acha por acento, sinônimo e erro de digitação", () => {
    expect(relevancia("Indicação", "indicacao")).toBe(1000);
    expect(relevancia("WhatsApp", "zap")).toBe(700);
    expect(relevancia("Instagram", "instagarm")).toBeGreaterThan(0);
    expect(relevancia("Comercial", "comercal")).toBeGreaterThan(0);
    expect(relevancia("Site", "whatsapp")).toBe(0);
  });
});

describe("CSV", () => {
  it("neutraliza fórmula em texto e preserva número negativo", () => {
    expect(montarCsv([["=SOMA(A1)", " +55", -3, 'a"b', null]])).toBe(
      `﻿"'=SOMA(A1)";"' +55";"-3";"a""b";""`,
    );
    expect(nomeDeArquivo("Negócios ganhos · Site")).toBe("estallo-negocios-ganhos-site.csv");
  });
});
