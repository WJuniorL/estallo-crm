import { describe, expect, it } from "vitest";

import type { TaxaDaEtapa } from "@/lib/metrics/taxa-da-etapa";
import { contagemDeNegocios, fraseDaTaxa, fraseDeTempoNaEtapa } from "./frases-da-etapa";

describe("contagemDeNegocios — a tela recompõe a frase, então pluraliza", () => {
  it("um lead não vira «1 leads»", () => {
    expect(contagemDeNegocios(1)).toBe("1 lead");
  });
  it("zero e muitos ficam no plural", () => {
    expect(contagemDeNegocios(0)).toBe("0 leads");
    expect(contagemDeNegocios(38)).toBe("38 leads");
  });
});

describe("fraseDaTaxa — a contagem com a amostra à vista", () => {
  const taxa = (over: Partial<TaxaDaEtapa>): TaxaDaEtapa => ({ total: 0, ganhos: 0, percentual: null, sugestao: null, ...over }) as TaxaDaEtapa;

  it("sem amostra é «sem dados» — nunca «0%»", () => {
    const f = fraseDaTaxa(taxa({}));
    expect(f).toContain("Sem dados");
    expect(f).not.toContain("0%");
  });

  it("com amostra mostra a fração; amostra pequena não convida a sugerir", () => {
    const f = fraseDaTaxa(taxa({ total: 7, ganhos: 3, percentual: 43, sugestao: null }));
    expect(f).toContain("7 leads encerrados passaram por esta etapa");
    expect(f).toContain("3 foram ganhos (43%)");
    expect(f).toContain("Poucos casos para sugerir.");
  });

  it("singular concorda", () => {
    expect(fraseDaTaxa(taxa({ total: 1, ganhos: 1, percentual: 100, sugestao: 100 }))).toContain(
      "1 lead encerrado passou por esta etapa; 1 foi ganho (100%).",
    );
  });
});

describe("fraseDeTempoNaEtapa", () => {
  it("etapa vazia não ganha frase", () => {
    expect(fraseDeTempoNaEtapa({ quantidade: 0, horas_mediana: null })).toBeNull();
    expect(fraseDeTempoNaEtapa({ quantidade: 3, horas_mediana: null })).toBeNull();
  });
  it("diz a origem da medida", () => {
    expect(fraseDeTempoNaEtapa({ quantidade: 2, horas_mediana: 30 })).toBe(
      "2 leads nesta etapa agora — mediana de 30 h desde a entrada (stage_changed_at).",
    );
  });
});
