/**
 * O AVISO DE SALDO DE OTIS COINS (migration 0729), num Postgres real: avisa uma
 * vez ao cruzar 20% da franquia e uma vez ao zerar, volta a avisar no ciclo
 * seguinte, e organização sem saldo não recebe nada.
 */
import { randomUUID } from "node:crypto";

import { beforeAll, describe, expect, it } from "vitest";

import { SQL_SALDO_DE_COINS } from "../../lib/otis/gate";

import { sql } from "./psql-transporte";

const ORG = randomUUID();
const ORG_SALTO = randomUUID();
const ORG_ISENTA = randomUUID();
const PLANO = randomUUID();

const ultimaLinha = (saida: string) => saida.split("\n").filter(Boolean).at(-1) ?? "";

/** "kind:status" de cada aviso de saldo, na ordem em que nasceram. */
const avisos = (org: string) =>
  ultimaLinha(
    sql(`select coalesce(string_agg(replace(kind, 'otis_coins_', '') || ':' || status, ',' order by created_at, kind), '-')
           from agent_inbox_items where organization_id = '${org}' and kind like 'otis_coins_%';`),
  );

const cobrar = (org: string, coins: number) =>
  sql(`insert into llm_calls (organization_id, purpose, provider, model, coins)
       values ('${org}', 'agent_turn', 'openai', 'm', ${coins});`);

const virar = (org: string) => {
  sql(`update otis_saldos set ciclo_inicio = now() - interval '40 days' where organization_id = '${org}';`);
  sql("select fn_otis_virar_ciclos();");
};

beforeAll(() => {
  sql(`
    insert into organizations (id, slug, legal_name, display_name) values
      ('${ORG}', 'aviso-${ORG}', 'Aviso', 'Aviso'),
      ('${ORG_SALTO}', 'salto-${ORG_SALTO}', 'Salto', 'Salto'),
      ('${ORG_ISENTA}', 'livre-${ORG_ISENTA}', 'Livre', 'Livre');
    insert into cobranca_planos (id, nome, preco_cents, intervalo, franquia_coins)
      values ('${PLANO}', 'Teste de aviso', 1000, 'mes', 100);
    insert into cobranca_assinaturas (organization_id, plano_id) values ('${ORG}', '${PLANO}'), ('${ORG_SALTO}', '${PLANO}');
  `);
});

describe("aviso de saldo de Otis Coins", () => {
  it("avisa uma vez ao cruzar 20% e não repete", () => {
    cobrar(ORG, 75); // 25: acima
    expect(avisos(ORG)).toBe("-");
    cobrar(ORG, 5); // 20: cruzou
    cobrar(ORG, 5);
    expect(avisos(ORG)).toBe("baixo:open");
  });

  it("avisa uma vez ao zerar, fechando o de saldo baixo", () => {
    cobrar(ORG, 15);
    cobrar(ORG, 5); // já em zero
    sql(`update otis_saldos set zerado_em = now() where organization_id = '${ORG}' and zerado_em is null;`);
    expect(avisos(ORG)).toBe("baixo:resolved,zerado:open");
  });

  it("a virada fecha o aviso e o ciclo seguinte avisa de novo", () => {
    virar(ORG);
    expect(avisos(ORG)).toBe("baixo:resolved,zerado:resolved");
    cobrar(ORG, 80);
    expect(avisos(ORG)).toBe("baixo:resolved,zerado:resolved,baixo:open");
  });

  it("quem pula direto para zero recebe só o de saldo acabado; o gate também o dispara", () => {
    cobrar(ORG_SALTO, 100);
    expect(avisos(ORG_SALTO)).toBe("zerado:open");
    virar(ORG_SALTO);
    // sobra menor que o preço: quem marca é o gate, ao recusar
    sql(`update otis_saldos set zerado_em = now() where organization_id = '${ORG_SALTO}' and zerado_em is null;`);
    expect(avisos(ORG_SALTO)).toBe("zerado:resolved,zerado:open");
  });

  it("reposição no mesmo ciclo reabre os dois avisos", () => {
    sql(`update otis_saldos set recarga_coins = recarga_coins + 100 where organization_id = '${ORG_SALTO}';`);
    expect(avisos(ORG_SALTO)).toBe("zerado:resolved,zerado:resolved");
    cobrar(ORG_SALTO, 180); // sobravam 200: 20, o limiar
    cobrar(ORG_SALTO, 20);
    expect(avisos(ORG_SALTO)).toBe("zerado:resolved,zerado:resolved,baixo:resolved,zerado:open");
  });

  it("o aviso vai ao barramento, de onde saem push e e-mail", () => {
    expect(
      ultimaLinha(sql(`select count(*) from event_log where organization_id = '${ORG_SALTO}'
                        and event_type = 'central.aviso_criado' and payload->>'kind' = 'otis_coins_zerado';`)),
    ).toBe("3");
  });

  it("a consulta do gate roda no banco: devolve o saldo, e nada para a isenta", () => {
    const ler = (org: string) =>
      sql(`prepare gate(uuid, uuid, text) as ${SQL_SALDO_DE_COINS};
           select 'inicio'; execute gate('${org}', null, 'agent_turn');`).split("inicio")[1]!.trim();
    expect(ler(ORG)).toBe("20|f");
    expect(ler(ORG_ISENTA)).toBe("");
  });

  it("organização sem saldo não recebe nada", () => {
    cobrar(ORG_ISENTA, 500);
    expect(avisos(ORG_ISENTA)).toBe("-");
  });

  it("o e-mail da categoria nasce ligado para membro novo", () => {
    expect(
      ultimaLinha(sql(`select column_default from information_schema.columns
                        where table_name = 'user_organizations' and column_name = 'avisos_por_email';`)),
    ).toMatch(/handoff.*otis_coins/);
  });
});
