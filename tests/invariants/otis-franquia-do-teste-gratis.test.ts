/**
 * TETO DA FRANQUIA NO TESTE GRÁTIS (migration 0757), num Postgres real: em teste
 * a franquia de Otis Coins é no máximo 2.000, qualquer que seja o plano; ao virar
 * ativa a empresa recebe o resto do plano; plano menor que o teto não é inflado.
 */
import { randomUUID } from "node:crypto";

import { beforeAll, describe, expect, it } from "vitest";

import { sql } from "./psql-transporte";

const ORG = randomUUID();
const PEQUENA = randomUUID();
const GRANDE = randomUUID();
const PEQUENO = randomUUID();
const GRANDE_PLANO = randomUUID();

const ultima = (saida: string) => saida.split("\n").filter(Boolean).at(-1) ?? "";
const um = (consulta: string) => ultima(sql(consulta));
const saldo = (org: string) => um(`select franquia_coins || '|' || franquia_concedida from otis_saldos where organization_id = '${org}';`);

beforeAll(() => {
  sql(`
    insert into organizations (id, slug, legal_name, display_name) values
      ('${ORG}', 'tg-${ORG}', 'Teste grátis', 'Teste grátis'), ('${PEQUENA}', 'tg-${PEQUENA}', 'Pequena', 'Pequena'), ('${GRANDE}', 'tg-${GRANDE}', 'Grande', 'Grande');
    insert into cobranca_planos (id, nome, preco_cents, intervalo, franquia_coins) values
      ('${PEQUENO}', 'Teto pequeno', 1000, 'mes', 500), ('${GRANDE_PLANO}', 'Teto grande', 3000, 'mes', 11500);
    insert into cobranca_assinaturas (organization_id, plano_id, estado, trial_ate) values
      ('${ORG}', '${GRANDE_PLANO}', 'trial', now() + interval '7 days'),
      ('${PEQUENA}', '${PEQUENO}', 'trial', now() + interval '7 days'),
      ('${GRANDE}', '${GRANDE_PLANO}', 'ativa', null);
  `);
});

describe("franquia de Otis Coins no teste grátis", () => {
  it("plano grande em teste: no máximo 2.000", () => {
    expect(saldo(ORG)).toBe("2000|2000");
  });

  it("plano menor que o teto não é inflado", () => {
    expect(saldo(PEQUENA)).toBe("500|500");
  });

  it("escolher outro plano grande durante o teste não passa do teto", () => {
    sql(`update cobranca_assinaturas set plano_id = '${PEQUENO}' where organization_id = '${ORG}';`);
    sql(`update cobranca_assinaturas set plano_id = '${GRANDE_PLANO}' where organization_id = '${ORG}';`);
    expect(saldo(ORG)).toBe("2000|2000");
  });

  it("ao virar ativa recebe o resto do plano, uma vez", () => {
    sql(`update cobranca_assinaturas set estado = 'ativa', trial_ate = null where organization_id = '${ORG}';`);
    expect(saldo(ORG)).toBe("11500|11500");
    sql(`select fn_otis_conceder_franquia('${ORG}');`);
    expect(saldo(ORG)).toBe("11500|11500");
  });

  it("quem já nasce ativa recebe o plano inteiro", () => {
    expect(saldo(GRANDE)).toBe("11500|11500");
  });
});
