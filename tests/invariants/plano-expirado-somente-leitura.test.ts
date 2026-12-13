import { beforeAll, describe, expect, it } from "vitest";

import { assinar, comoUsuario, criarOrg, criarPlano, criarUsuarios, erroDe, uuid, valor, vincular } from "./cobranca-helpers";
import { sql } from "./gov-helpers";

const P = "07380000-0000-4000-8000";
const PLANO = uuid(P, 1);
const USUARIO = uuid(P, 2);
const ORG = uuid(P, 3);
const ISENTA = uuid(P, 4);
const OUTRA = uuid(P, 5);
const CONTATO = uuid(P, 6);

function estado(valorEstado: "ativa" | "em_atraso", horas: number): void {
  sql(`update public.cobranca_assinaturas set estado = '${valorEstado}',
    vencida_desde = now() - make_interval(hours => ${horas}) where organization_id = '${ORG}';`);
}

function gravarContato(org: string): string {
  return `with gravado as (
    insert into public.contacts (organization_id, display_name)
    values ('${org}', 'Nome novo') returning display_name
  ) select display_name from gravado`;
}

describe("plano expirado na API do banco", () => {
  beforeAll(() => {
    criarPlano({ id: PLANO, nome: "Prazo de renovação" });
    criarOrg(ORG, "prazo-de-renovacao");
    criarOrg(ISENTA, "prazo-de-renovacao-isenta");
    criarOrg(OUTRA, "prazo-de-renovacao-outra");
    criarUsuarios([[USUARIO, "prazo-de-renovacao@invariant.test"]]);
    vincular(USUARIO, ORG, "admin");
    vincular(USUARIO, ISENTA, "admin");
    assinar(ORG, PLANO);
    sql(`insert into public.contacts (id, organization_id, display_name)
      values ('${CONTATO}', '${ORG}', 'Histórico preservado');`);
    sql(`create function public.prova_plano_escrita_indireta() returns void
      language sql security definer set search_path = '' as
      $func$ update public.contacts set display_name = 'Mudança indireta' where id = '${CONTATO}'; $func$;
      revoke execute on function public.prova_plano_escrita_indireta() from public, anon;
      grant execute on function public.prova_plano_escrita_indireta() to authenticated;`);
  });

  it("permite consultar, recusa inserir e mantém a linha nas tentativas de editar ou excluir", () => {
    estado("em_atraso", 121);
    expect(valor(comoUsuario(USUARIO, `select display_name from public.contacts where id = '${CONTATO}'`))).toBe("Histórico preservado");
    expect(erroDe(comoUsuario(USUARIO, gravarContato(ORG)))).toContain("42501");
    expect(erroDe(comoUsuario(USUARIO, "select public.prova_plano_escrita_indireta()"))).toContain("plano_expirado");
    expect(valor(comoUsuario(USUARIO, `with alterada as (
      update public.contacts set display_name = 'Mudou' where id = '${CONTATO}' returning 1
    ) select count(*) from alterada`))).toBe("0");
    expect(valor(comoUsuario(USUARIO, `with apagada as (
      delete from public.contacts where id = '${CONTATO}' returning 1
    ) select count(*) from apagada`))).toBe("0");
    expect(valor(`select display_name from public.contacts where id = '${CONTATO}'`)).toBe("Histórico preservado");
  });

  it("preserva a tolerância e libera após a confirmação do pagamento", () => {
    estado("em_atraso", 119);
    expect(valor(`select public.fn_org_operante('${ORG}')`)).toBe("t");
    expect(valor(comoUsuario(USUARIO, gravarContato(ORG)))).toBe("Nome novo");
    estado("em_atraso", 121);
    expect(valor(`select public.fn_org_operante('${ORG}')`)).toBe("f");
    expect(erroDe(comoUsuario(USUARIO, gravarContato(ORG)))).toContain("42501");
    estado("ativa", 121);
    expect(valor(`select public.fn_org_operante('${ORG}')`)).toBe("t");
    expect(valor(comoUsuario(USUARIO, gravarContato(ORG)))).toBe("Nome novo");
  });

  it("a isenta opera e o usuário não consulta a regra de uma empresa sem vínculo", () => {
    expect(valor(comoUsuario(USUARIO, gravarContato(ISENTA)))).toBe("Nome novo");
    expect(valor(comoUsuario(USUARIO, `select public.fn_plano_permite_escrita('${OUTRA}')`))).toBe("f");
  });
});
