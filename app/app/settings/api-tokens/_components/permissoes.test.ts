import { describe, expect, it } from "vitest";

import { faltaNaChave, resumoDasPermissoes } from "./permissoes";

const t = (s: string) => s;

describe("permissões da chave de API", () => {
  it("avisa quando a combinação não funcionaria na API", () => {
    expect(faltaNaChave([], "", t)).toMatch(/ao menos uma/);
    expect(faltaNaChave(["contacts:read"], "", t)).toBeNull();
    expect(faltaNaChave(["messages:on_behalf"], "", t)).toMatch(/em nome de um atendente/);
    expect(faltaNaChave(["messages:on_behalf", "messages:write"], "", t)).toBeNull();
    expect(faltaNaChave(["config:read"], "role:manager", t)).toMatch(/Administrador/);
    expect(faltaNaChave(["config:write"], "role:admin", t)).toBeNull();
  });

  it("chave antiga só com permissão que saiu diz que não serve mais", () => {
    expect(resumoDasPermissoes(["leads:read", "audit:read"], t)).toMatch(/Sem permissão válida/);
    expect(resumoDasPermissoes(["leads:read", "contacts:read"], t)).toBe("Contatos (leitura)");
    expect(resumoDasPermissoes(["config:write", "role:admin"], t)).toBe(
      "Administrador · Configuração do agente que atende",
    );
  });
});
