import { describe, expect, it } from "vitest";

import { PREFIXO_DA_CHAVE_DE_EXECUCAO } from "@/lib/ai/runtime/prefixo-da-chave";

import { updateLeadSchema } from "./leads";
import { createApiTokenSchema } from "./team";

const aceita = (extra: object) =>
  createApiTokenSchema.safeParse({ name: "Site da empresa", scopes: ["contacts:read"], ...extra })
    .success;

describe("criação de chave de API", () => {
  it("aceita permissão com nível e validade", () => {
    expect(aceita({ scopes: ["config:write", "role:admin"], expires_in_days: 365 })).toBe(true);
  });

  it.each([
    ["identidade de agente", ["contacts:read", "actor:ai_agent"]],
    ["execução de agente", ["contacts:read", "agent_run:x"]],
    ["integração interna", ["contacts:read", "integration:x"]],
    ["permissão que nada cobra", ["audit:read"]],
    ["só o nível, sem permissão", ["role:admin"]],
    ["vazio", []],
  ])("recusa %s", (_, scopes) => expect(aceita({ scopes })).toBe(false));

  it("recusa nome que a lista esconderia, inclusive com espaço na frente", () => {
    expect(aceita({ name: `${PREFIXO_DA_CHAVE_DE_EXECUCAO}abc` })).toBe(false);
    expect(aceita({ name: `  ${PREFIXO_DA_CHAVE_DE_EXECUCAO}abc` })).toBe(false);
    expect(aceita({ name: "    " })).toBe(false);
  });

  it.each([0, -1, 366, 1.5])("recusa validade de %s dias", (expires_in_days) =>
    expect(aceita({ expires_in_days })).toBe(false),
  );
});

describe("atualização de lead", () => {
  it("limita etiquetas e campos personalizados", () => {
    expect(updateLeadSchema.safeParse({ tags: ["vip"], custom_fields: { a: "b" } }).success).toBe(
      true,
    );
    expect(updateLeadSchema.safeParse({ tags: Array(201).fill("x") }).success).toBe(false);
    expect(updateLeadSchema.safeParse({ custom_fields: { a: "x".repeat(33_000) } }).success).toBe(
      false,
    );
  });
});
