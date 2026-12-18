/**
 * Spec 23: a regra pura (ajuste → departamento → padrão de hoje → teto do papel), o mapa resource → módulo e as
 * telas fechadas. A mesma regra roda no SQL e a paridade é provada em `tests/invariants/permissoes-departamentos`.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { calcularPermissao, origemDosCampos } from "@/lib/permissoes/efetiva";
import { MODULO_DO_RESOURCE, moduloFechado, telaFechada } from "@/lib/permissoes/modulos";

describe("calcularPermissao", () => {
  it("sem departamento e sem ajuste é o acesso de hoje (sem recorte)", () => {
    const p = calcularPermissao({ papel: "agent", departamento: null, ajuste: null, modo: "own" });
    expect(p.recorte).toBe(false);
    expect(p.recursos.conversas.visibilidade).toBe("somente_meus");
    expect(p.recursos.negocios.visibilidade).toBe("somente_meus");
    expect(p.recursos.contatos.visibilidade).toBe("todos");
    expect(calcularPermissao({ papel: "agent", departamento: null, ajuste: null }).recursos.conversas.visibilidade).toBe("meus");
    expect(calcularPermissao({ papel: "agent", departamento: null, ajuste: null, modo: "all" }).recursos.conversas.visibilidade).toBe("todos");
    expect(calcularPermissao({ papel: "manager", departamento: null, ajuste: null, modo: "own" }).recursos.conversas.visibilidade).toBe("todos");
  });

  it("o ajuste vence o departamento, campo a campo, e o departamento vence o visibility_mode", () => {
    const p = calcularPermissao({
      papel: "agent",
      modo: "own",
      departamento: { recursos: { conversas: { visibilidade: "departamento", excluir: false } }, canais: ["c1"] },
      ajuste: { recursos: { conversas: { excluir: true } }, funis: ["f1"] },
    });
    expect(p.recorte).toBe(true);
    expect(p.recursos.conversas.visibilidade).toBe("departamento");
    expect(p.recursos.conversas.excluir).toBe(false); // teto: excluir conversa é de gerente
    expect(p.canais).toEqual(["c1"]);
    expect(p.funis).toEqual(["f1"]);
    expect(origemDosCampos({ recursos: { conversas: { visibilidade: "todos" } } }, { recursos: { conversas: { exportar: false } } }).recursos.conversas)
      .toEqual({ visibilidade: "departamento", excluir: "padrao", exportar: "ajuste" });
  });

  it("o papel é o teto: leitor não exclui nem exporta, mesmo liberado", () => {
    const tudo = { recursos: { contatos: { visibilidade: "todos" as const, excluir: true, exportar: true } } };
    const leitor = calcularPermissao({ papel: "viewer", departamento: tudo, ajuste: tudo });
    expect(leitor.recursos.contatos).toMatchObject({ excluir: false, exportar: false });
    const atendente = calcularPermissao({ papel: "agent", departamento: tudo, ajuste: null });
    expect(atendente.recursos.contatos).toMatchObject({ excluir: true, exportar: true });
    expect(atendente.recursos.agentes).toMatchObject({ excluir: false, exportar: false }); // ação que não existe
  });

  it("administrador ignora departamento e ajuste", () => {
    const fechado = { recursos: { conversas: { visibilidade: "nenhum" as const, excluir: false } }, canais: ["c1"] };
    const p = calcularPermissao({ papel: "admin", departamento: fechado, ajuste: fechado });
    expect(p.recorte).toBe(false);
    expect(p.recursos.conversas).toEqual({ visibilidade: "todos", excluir: true, exportar: true });
    expect(p.canais).toEqual([]);
  });
});

describe("módulo fechado", () => {
  it("agentes, automações e configurações só fecham rota de gerente para cima", () => {
    expect(moduloFechado("contatos", "nenhum", 2, 4)).toBe(true);
    expect(moduloFechado("agentes", "nenhum", 2, 4)).toBe(false);
    expect(moduloFechado("agentes", "nenhum", 4, 4)).toBe(true);
    expect(moduloFechado("contatos", "meus", 2, 4)).toBe(false);
  });

  it("a tela some do menu e da URL, menos as pessoais", () => {
    expect(telaFechada("/app/contacts/123", ["contatos"])).toBe(true);
    expect(telaFechada("/app/contactsx", ["contatos"])).toBe(false);
    expect(telaFechada("/app/settings/atendimento", ["configuracoes"])).toBe(true);
    expect(telaFechada("/app/settings/profile", ["configuracoes"])).toBe(false);
    expect(telaFechada("/app/inbox", undefined)).toBe(false);
  });
});

/** Todo `resource:` usado com `requireRole` está classificado; o que falta não seria recortado. */
describe("MODULO_DO_RESOURCE", () => {
  it("classifica todo resource de requireRole", () => {
    const achados = new Set<string>();
    const varrer = (dir: string) => {
      for (const nome of readdirSync(dir)) {
        const caminho = join(dir, nome);
        if (statSync(caminho).isDirectory()) varrer(caminho);
        else if (/\.tsx?$/.test(nome) && !/\.test\.tsx?$/.test(nome)) {
          for (const m of readFileSync(caminho, "utf8").matchAll(/requireRole\([^)]*?resource:\s*["']([a-z_]+)["']/gs)) achados.add(m[1]!);
        }
      }
    };
    varrer("app");
    varrer("lib");
    expect(achados.size).toBeGreaterThan(30);
    expect([...achados].filter((r) => !(r in MODULO_DO_RESOURCE)).sort()).toEqual([]);
  });
});
