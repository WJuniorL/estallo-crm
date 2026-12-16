import { describe, it, expect } from "vitest";
import { evaluateConditions, resolveField } from "@/lib/automation/conditions";

const ctx = {
  event: { to_stage_id: "s2", added_tags: ["vip", "novo"] },
  lead: { title: "Ana", custom_fields: { utm_source: "instagram" }, value_cents: 5000 },
};

describe("resolveField", () => {
  it("path aninhado", () => expect(resolveField(ctx, "lead.custom_fields.utm_source")).toBe("instagram"));
  it("path ausente → undefined", () => expect(resolveField(ctx, "lead.nope.x")).toBeUndefined());
});

describe("evaluateConditions", () => {
  it("lista vazia → true (regra sem condição dispara sempre)", () =>
    expect(evaluateConditions([], ctx)).toBe(true));
  it("eq string", () =>
    expect(evaluateConditions([{ field: "event.to_stage_id", op: "eq", value: "s2" }], ctx)).toBe(true));
  it("eq com coerção numérica (valor sempre chega como string da UI)", () =>
    expect(evaluateConditions([{ field: "lead.value_cents", op: "eq", value: "5000" }], ctx)).toBe(true));
  it("neq", () =>
    expect(evaluateConditions([{ field: "event.to_stage_id", op: "neq", value: "s1" }], ctx)).toBe(true));
  it("contains em array", () =>
    expect(evaluateConditions([{ field: "event.added_tags", op: "contains", value: "vip" }], ctx)).toBe(true));
  it("contains em string (case-insensitive)", () =>
    expect(evaluateConditions([{ field: "lead.custom_fields.utm_source", op: "contains", value: "INSTA" }], ctx)).toBe(true));

  /**
   * #956: em lista, `contains` exigia a tag IDÊNTICA, com caixa. Quem escreve a
   * regra digita "Google"; a tag guardada é `google` (o editor de tags do
   * contato no Inbox grava em minúsculas) ou `google ads`. O rótulo na tela é
   * "contém" — e em texto ele já era "contém" sem caixa.
   */
  const comTags = (tags: string[]) => ({ event: { added_tags: tags } });
  it("contém em lista: casa a tag de caixa diferente", () =>
    expect(
      evaluateConditions([{ field: "event.added_tags", op: "contains", value: "Google" }], comTags(["google"])),
    ).toBe(true));
  // Os dois casos abaixo eram POSITIVOS na primeira versão do #957 ("pedaço da
  // tag"). O dono escolheu pertinência: a regra que o operador escreveu para
  // `Google` não passa a alcançar quem tem `Google Ads`. São o controle que
  // separa a decisão (B) da (A) — sem eles, "casa a caixa diferente" sozinho é
  // satisfeito pelas duas.
  it("contém em lista: NÃO casa pedaço de tag", () =>
    expect(
      evaluateConditions([{ field: "event.added_tags", op: "contains", value: "Google" }], comTags(["Google Ads"])),
    ).toBe(false));
  it("contém em lista: NÃO casa o texto no meio da tag", () =>
    expect(
      evaluateConditions([{ field: "event.added_tags", op: "contains", value: "google" }], comTags(["tráfego google"])),
    ).toBe(false));
  it("contém em lista: NÃO casa prefixo de outra tag", () =>
    expect(
      evaluateConditions([{ field: "event.added_tags", op: "contains", value: "vip" }], comTags(["vip ouro"])),
    ).toBe(false));
  it("contém em TEXTO continua sendo contém", () =>
    expect(
      evaluateConditions(
        [{ field: "event.event_type_name", op: "contains", value: "manutenção" }],
        { event: { event_type_name: "Manutenção preventiva" } },
      ),
    ).toBe(true));
  it("contém em lista: NÃO casa tag sem relação", () =>
    expect(
      evaluateConditions([{ field: "event.added_tags", op: "contains", value: "Google" }], comTags(["indicação", "vip"])),
    ).toBe(false));
  it("E entre múltiplas: uma falsa derruba", () =>
    expect(
      evaluateConditions(
        [
          { field: "event.to_stage_id", op: "eq", value: "s2" },
          { field: "lead.title", op: "eq", value: "Bia" },
        ],
        ctx,
      ),
    ).toBe(false));
  it("campo ausente → condição falsa, não erro", () =>
    expect(evaluateConditions([{ field: "lead.ghost", op: "eq", value: "x" }], ctx)).toBe(false));
  it("campo ausente com neq → true (ausente ≠ valor)", () =>
    expect(evaluateConditions([{ field: "lead.ghost", op: "neq", value: "x" }], ctx)).toBe(true));
});

describe("evaluateConditions — operadores numéricos e de existência", () => {
  const c = (field: string, op: "gte" | "lte" | "exists" | "not_exists", value = "") => [{ field, op, value }];

  it("gte e lte comparam como número", () => {
    expect(evaluateConditions(c("lead.value_cents", "gte", "5000"), ctx)).toBe(true);
    expect(evaluateConditions(c("lead.value_cents", "gte", "5001"), ctx)).toBe(false);
    expect(evaluateConditions(c("lead.value_cents", "lte", "5000"), ctx)).toBe(true);
    expect(evaluateConditions(c("lead.value_cents", "lte", "4999"), ctx)).toBe(false);
  });
  it("aceita vírgula decimal, que é como o operador digita", () =>
    expect(evaluateConditions([{ field: "lead.preco", op: "gte", value: "1,5" }], { lead: { preco: "2,0" } })).toBe(
      true,
    ));
  it("texto que não é número nunca satisfaz gte/lte", () => {
    expect(evaluateConditions(c("lead.title", "gte", "1"), ctx)).toBe(false);
    expect(evaluateConditions(c("lead.value_cents", "lte", "abc"), ctx)).toBe(false);
  });
  it("campo vazio não vira zero", () =>
    expect(evaluateConditions(c("lead.vazio", "lte", "10"), { lead: { vazio: "" } })).toBe(false));
  it("exists: valor, número zero e lista com item existem", () => {
    expect(evaluateConditions(c("lead.title", "exists"), ctx)).toBe(true);
    expect(evaluateConditions(c("lead.zero", "exists"), { lead: { zero: 0 } })).toBe(true);
    expect(evaluateConditions(c("event.added_tags", "exists"), ctx)).toBe(true);
  });
  it("exists: ausente, nulo, vazio e lista vazia não existem", () => {
    for (const lead of [{}, { x: null }, { x: "" }, { x: "   " }, { x: [] }]) {
      expect(evaluateConditions(c("lead.x", "exists"), { lead })).toBe(false);
      expect(evaluateConditions(c("lead.x", "not_exists"), { lead })).toBe(true);
    }
  });
  it("not_exists é o inverso de exists", () =>
    expect(evaluateConditions(c("lead.title", "not_exists"), ctx)).toBe(false));
});

describe("evaluateConditions — E e OU", () => {
  const duas = [
    { field: "event.to_stage_id", op: "eq" as const, value: "s2" },
    { field: "lead.title", op: "eq" as const, value: "Bia" },
  ];
  it("E é o padrão: uma falsa derruba", () => expect(evaluateConditions(duas, ctx)).toBe(false));
  it("OU: uma verdadeira basta", () => expect(evaluateConditions(duas, ctx, "or")).toBe(true));
  it("OU: todas falsas → false", () =>
    expect(evaluateConditions(duas.map((d) => ({ ...d, value: "zzz" })), ctx, "or")).toBe(false));
  it("lista vazia é verdadeira também no OU", () => expect(evaluateConditions([], ctx, "or")).toBe(true));
});
