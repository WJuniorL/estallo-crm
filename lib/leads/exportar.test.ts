import { describe, expect, it } from "vitest";

import { csvDosLeads, type LinhaExportadaDeLead } from "./exportar";
import { lerPlanilhaDeLeads } from "./planilha";

const base: LinhaExportadaDeLead = {
  id: "11111111-1111-4111-8111-111111111111",
  title: "Reforma do apartamento 402",
  description: "Pediu orçamento, com vírgula",
  value_cents: 1250050,
  source: "indicacao",
  tags: ["quente", "retorno"],
  status: "open",
  created_at: "2026-12-18T10:00:00.000Z",
  etapa: "Primeiro contato",
  contato: { name: "Ana Souza", phone_number: "+5511988887777", email: "ana@exemplo.com" },
};

describe("csvDosLeads", () => {
  it("escreve os cabeçalhos do importador, com BOM e uma linha por lead", () => {
    const csv = csvDosLeads([base]);
    expect(csv.startsWith("﻿nome,nome do contato,telefone,email,valor,origem,tags,observacao,")).toBe(true);
    expect(csv.trimEnd().split("\r\n")).toHaveLength(2);
    expect(csv).toContain('"12500,50"');
    expect(csv).toContain("quente;retorno");
  });

  it("protege célula que viraria fórmula na planilha", () => {
    const csv = csvDosLeads([{ ...base, title: "=HYPERLINK(\"http://x\")" }]);
    expect(csv).toContain("'=HYPERLINK");
  });

  it("volta pelo importador sem acusar coluna desconhecida e sem perder valor nem contato", () => {
    const lido = lerPlanilhaDeLeads(csvDosLeads([base]).replace("﻿", ""));
    if ("erro" in lido) throw new Error(lido.erro);
    expect(lido.colunasIgnoradas).toEqual([]);
    expect(lido.erros).toEqual([]);
    expect(lido.leads).toHaveLength(1);
    const l = lido.leads[0]!;
    expect(l.title).toBe("Reforma do apartamento 402");
    expect(l.value_cents).toBe(1250050);
    expect(l.nome_do_contato).toBe("Ana Souza");
    expect(l.email).toBe("ana@exemplo.com");
    expect(l.tags).toEqual(["quente", "retorno"]);
  });

  it("lead sem valor, sem contato e sem tags sai com células vazias", () => {
    const csv = csvDosLeads([{ ...base, value_cents: null, contato: null, tags: null, description: null }]);
    const linha = csv.trimEnd().split("\r\n")[1]!;
    expect(linha.startsWith("Reforma do apartamento 402,,,,,indicacao,,,")).toBe(true);
  });
});
