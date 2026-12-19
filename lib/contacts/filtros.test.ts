import { describe, expect, it } from "vitest";

import type { DefinicaoDeCampo } from "@/lib/campos/definicao";
import { SEM_FILTROS, paramDeCampos, quantosFiltros } from "./filtros";

const def = (key: string, type: DefinicaoDeCampo["type"]) => ({ key, type }) as DefinicaoDeCampo;

describe("filtros de contatos", () => {
  it("campo vira `chave:modo:valor`; lista e sim/não comparam igual, texto contém", () => {
    const defs = [def("plano", "select"), def("obs", "text"), def("ativo", "boolean"), def("idade", "number")];
    expect(paramDeCampos({ plano: "ouro", obs: " vip ", ativo: "true", idade: "30" }, defs)).toEqual([
      "plano:eq:ouro",
      "obs:contem:vip",
      "ativo:eq:true",
    ]);
  });

  it("campo vazio ou desconhecido não gera filtro", () => {
    expect(paramDeCampos({ plano: "", fantasma: "x" }, [def("plano", "select")])).toEqual([]);
  });

  it("conta cada grupo de filtro uma vez", () => {
    expect(quantosFiltros(SEM_FILTROS)).toBe(0);
    expect(
      quantosFiltros({ ...SEM_FILTROS, tags: ["a", "b"], origens: ["site"], ganhoDe: "3", ganhoAte: "9", soPessoais: true }),
    ).toBe(4);
  });
});
