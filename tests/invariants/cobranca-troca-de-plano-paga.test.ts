/**
 * SUBIR DE PLANO PAGA A DIFERENÇA (migration 0756), num Postgres real: o plano
 * novo só vale com a sessão paga registrada, uma vez por sessão, só na própria
 * empresa, e a tabela e a função não são alcançáveis por quem tem só a anon key.
 */
import { randomUUID } from "node:crypto";

import { beforeAll, describe, expect, it } from "vitest";

import { sql } from "./psql-transporte";

const ORG = randomUUID();
const VIZINHA = randomUUID();
const PEQUENO = randomUUID();
const GRANDE = randomUUID();

const ultima = (saida: string) => saida.split("\n").filter(Boolean).at(-1) ?? "";
const um = (consulta: string) => ultima(sql(consulta));
const plano = (org: string) =>
  um(
    `select plano_id || '|' || coalesce(plano_agendado_id::text, '') from cobranca_assinaturas where organization_id = '${org}';`,
  );
const aplicar = (org: string, sessao: string) =>
  um(`select fn_cobranca_aplicar_troca_paga('${org}', '${sessao}');`);
const reservar = (org: string, sessao: string) =>
  sql(`insert into cobranca_trocas_de_plano (organization_id, plano_origem_id, plano_destino_id, valor_cents, sessao_id, url, expira_em)
       values ('${org}', '${PEQUENO}', '${GRANDE}', 3468, '${sessao}', 'https://x', now() + interval '1 day');`);

beforeAll(() => {
  sql(`
    insert into organizations (id, slug, legal_name, display_name) values
      ('${ORG}', 'tp-${ORG}', 'Troca', 'Troca'), ('${VIZINHA}', 'tp-${VIZINHA}', 'Vizinha', 'Vizinha');
    insert into cobranca_planos (id, nome, preco_cents, intervalo, franquia_coins) values
      ('${PEQUENO}', 'Troca pequeno', 1000, 'mes', 100), ('${GRANDE}', 'Troca grande', 3000, 'mes', 500);
    insert into cobranca_assinaturas (organization_id, plano_id, plano_agendado_id) values
      ('${ORG}', '${PEQUENO}', '${PEQUENO}'), ('${VIZINHA}', '${PEQUENO}', null);
  `);
});

describe("troca de plano para cima, paga pela diferença", () => {
  it("sessão desconhecida não troca nada", () => {
    expect(aplicar(ORG, "cs_nao_existe")).toBe("desconhecida");
    expect(plano(ORG)).toBe(`${PEQUENO}|${PEQUENO}`);
  });

  it("a sessão paga aplica uma vez, limpa o downgrade agendado e concede a franquia do plano novo", () => {
    reservar(ORG, "cs_um");
    expect(aplicar(ORG, "cs_um")).toBe("aplicada");
    expect(plano(ORG)).toBe(`${GRANDE}|`);
    expect(um(`select franquia_coins from otis_saldos where organization_id = '${ORG}';`)).toBe(
      "500",
    );
    expect(aplicar(ORG, "cs_um")).toBe("ja_aplicada");
    expect(
      um(
        `select count(*) from cobranca_trocas_de_plano where organization_id = '${ORG}' and estado = 'aplicada';`,
      ),
    ).toBe("1");
  });

  it("a sessão de uma empresa não troca o plano de outra", () => {
    expect(aplicar(VIZINHA, "cs_um")).toBe("desconhecida");
    expect(plano(VIZINHA)).toBe(`${PEQUENO}|`);
  });

  it("assinatura cancelada no meio: não aplica e a tentativa fica aberta", () => {
    reservar(VIZINHA, "cs_cancelada");
    sql(
      `update cobranca_assinaturas set estado = 'cancelada' where organization_id = '${VIZINHA}';`,
    );
    expect(aplicar(VIZINHA, "cs_cancelada")).toBe("sem_assinatura");
    expect(plano(VIZINHA)).toBe(`${PEQUENO}|`);
  });

  it("só uma tentativa aberta por empresa e uma linha por sessão", () => {
    sql(`insert into cobranca_trocas_de_plano (organization_id, plano_origem_id, plano_destino_id, valor_cents, expira_em)
         values ('${ORG}', '${PEQUENO}', '${GRANDE}', 100, now() + interval '1 day');`);
    expect(() =>
      sql(`insert into cobranca_trocas_de_plano (organization_id, plano_origem_id, plano_destino_id, valor_cents, expira_em)
           values ('${ORG}', '${PEQUENO}', '${GRANDE}', 100, now() + interval '1 day');`),
    ).toThrow(/duplicate key/);
    expect(() => reservar(ORG, "cs_um")).toThrow(/duplicate key/);
  });

  it("só o servidor aplica e só ele lê a tabela", () => {
    expect(
      um(`select has_function_privilege('anon', 'public.fn_cobranca_aplicar_troca_paga(uuid,text)', 'execute') || '|' ||
                 has_function_privilege('authenticated', 'public.fn_cobranca_aplicar_troca_paga(uuid,text)', 'execute');`),
    ).toBe("false|false");
    for (const papel of ["anon", "authenticated"]) {
      expect(() => sql(`set role ${papel}; select 1 from cobranca_trocas_de_plano;`)).toThrow(
        /permission denied/,
      );
    }
  });
});
