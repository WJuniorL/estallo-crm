import { describe, expect, it } from "vitest";
import { filtrarOrdenado, normalizar, pontuar, type OpcaoBuscavel } from "@/lib/busca/busca-tolerante";

const opcoes: OpcaoBuscavel[] = [
  { value: "lead.stage_changed", label: "Quando um lead mudar de etapa", sinonimos: "funil pipeline estágio fase kanban" },
  { value: "lead.created", label: "Quando um lead for criado", sinonimos: "novo cadastro contato" },
  { value: "add_tag", label: "Adicionar etiqueta", sinonimos: "tag marcador" },
  { value: "assign", label: "Atribuir responsável", sinonimos: "dono vendedor atendente" },
  { value: "wait", label: "Aguardar", sinonimos: "esperar delay pausa" },
];
const achar = (q: string) => filtrarOrdenado(opcoes, q).map((o) => o.value);

describe("busca tolerante", () => {
  it("ignora acento, caixa e pontuação", () => {
    expect(normalizar("  Atribuir RESPONSÁVEL! ")).toBe("atribuir responsavel");
    expect(achar("responsavel")).toEqual(["assign"]);
    expect(achar("ATRIBUIR")).toEqual(["assign"]);
  });
  it("acha por sinônimo", () => {
    expect(achar("tag")).toEqual(["add_tag"]);
    expect(achar("delay")).toEqual(["wait"]);
    expect(achar("kanban")).toEqual(["lead.stage_changed"]);
  });
  it("tolera erro de digitação", () => {
    expect(achar("etiqeta")).toEqual(["add_tag"]);
    expect(achar("agurdar")).toEqual(["wait"]);
    expect(achar("atribuir responsavl")).toEqual(["assign"]);
  });
  it("vários termos: todos precisam casar, em qualquer ordem", () => {
    expect(achar("etapa lead")).toEqual(["lead.stage_changed"]);
    expect(achar("etapa tag")).toEqual([]);
  });
  it("o nome vence o sinônimo, e o começo do nome vence o meio", () => {
    expect(achar("lead")).toEqual(["lead.stage_changed", "lead.created"]);
    expect(pontuar(opcoes[2]!, "adicionar")).toBeGreaterThan(pontuar(opcoes[2]!, "marcador"));
  });
  it("busca vazia devolve tudo na ordem original; sem casar devolve nada", () => {
    expect(achar("")).toEqual(opcoes.map((o) => o.value));
    expect(achar("zzzzqq")).toEqual([]);
  });
});
