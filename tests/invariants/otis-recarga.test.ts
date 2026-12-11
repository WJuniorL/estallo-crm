/**
 * A RECARGA DE OTIS COINS (migration 0732), num Postgres real: uma sessão paga
 * credita uma vez, o saldo que sobe religa a conversa uma vez, e o crédito pago
 * não some quando a assinatura é apagada.
 */
import { randomUUID } from "node:crypto";

import { beforeAll, describe, expect, it } from "vitest";

import { sql } from "./psql-transporte";

const ORG = randomUUID();
const VIZINHA = randomUUID();
const PLANO = randomUUID();
const SESSAO_WA = randomUUID();
const CONTATO = randomUUID();
const CONVERSA = randomUUID();

const ultima = (saida: string) => saida.split("\n").filter(Boolean).at(-1) ?? "";
const um = (consulta: string) => ultima(sql(consulta));
const saldo = (org: string) =>
  um(`select coalesce((select franquia_coins || '|' || recarga_coins from otis_saldos where organization_id = '${org}'), '');`);
const creditar = (org: string, sessao: string, coins: number) => um(`select fn_otis_creditar_recarga('${org}', '${sessao}', ${coins});`);
const avisosDeVolta = () => um(`select count(*) from agent_inbox_items where organization_id = '${ORG}' and kind = 'otis_coins_retomado';`);

beforeAll(() => {
  sql(`
    insert into organizations (id, slug, legal_name, display_name) values
      ('${ORG}', 'rec-${ORG}', 'Recarga', 'Recarga'), ('${VIZINHA}', 'rec-${VIZINHA}', 'Vizinha', 'Vizinha');
    insert into cobranca_planos (id, nome, preco_cents, intervalo, franquia_coins) values ('${PLANO}', 'Recarga teste', 1000, 'mes', 100);
    insert into cobranca_assinaturas (organization_id, plano_id) values ('${ORG}', '${PLANO}'), ('${VIZINHA}', '${PLANO}');
    insert into channel_sessions (id, organization_id, waha_session_name, status, webhook_secret_encrypted)
      values ('${SESSAO_WA}', '${ORG}', 'rec-${SESSAO_WA}', 'WORKING', '\\x00'::bytea);
    insert into contacts (id, organization_id, name, phone_number) values ('${CONTATO}', '${ORG}', 'Lead', '+5511912340000');
    insert into conversations (id, organization_id, contact_id, channel_session_id, status, is_group, last_inbound_at)
      values ('${CONVERSA}', '${ORG}', '${CONTATO}', '${SESSAO_WA}', 'open', false, now());
    update otis_saldos set franquia_coins = 0 where organization_id = '${ORG}';
  `);
});

describe("recarga de Otis Coins", () => {
  it("o crédito religa a conversa desligada; entregar duas vezes não credita nem avisa duas vezes", () => {
    expect(um(`select fn_otis_silenciar('${ORG}', '${CONVERSA}');`)).toBe("t");

    expect(creditar(ORG, "cs_um", 2500)).toBe("t");
    expect(saldo(ORG)).toBe("0|2500");
    expect(um(`select (bot_silenced_until is null and coins_silenciada_em is null) from conversations where id = '${CONVERSA}';`)).toBe("t");
    expect(avisosDeVolta()).toBe("1");

    expect(creditar(ORG, "cs_um", 2500)).toBe("f");
    expect(saldo(ORG)).toBe("0|2500");
    expect(avisosDeVolta()).toBe("1");
    expect(um(`select count(*) from otis_movimentos where organization_id = '${ORG}' and tipo = 'recarga';`)).toBe("1");
    expect(saldo(VIZINHA)).toBe("100|0");
  });

  it("assinatura apagada: a empresa vira isenta, o crédito fica guardado e volta uma vez quando ela assina", () => {
    sql(`delete from cobranca_assinaturas where organization_id = '${ORG}';`);
    expect(saldo(ORG)).toBe("");
    // pagamento confirmado com a empresa já sem saldo: guardado, sem recriar a linha
    expect(creditar(ORG, "cs_atrasada", 100)).toBe("t");
    expect(saldo(ORG)).toBe("");

    sql(`insert into cobranca_assinaturas (organization_id, plano_id) values ('${ORG}', '${PLANO}');`);
    expect(saldo(ORG)).toBe("100|2600");
    sql(`select fn_otis_conceder_franquia('${ORG}');`);
    expect(saldo(ORG)).toBe("100|2600");

    // segundo ciclo de sair e voltar não duplica
    sql(`delete from cobranca_assinaturas where organization_id = '${ORG}';`);
    sql(`insert into cobranca_assinaturas (organization_id, plano_id) values ('${ORG}', '${PLANO}');`);
    expect(saldo(ORG)).toBe("100|2600");
  });

  it("apagar a organização com recarga não quebra", () => {
    creditar(VIZINHA, "cs_vizinha", 50);
    expect(() => sql(`delete from organizations where id = '${VIZINHA}';`)).not.toThrow();
  });

  it("só o servidor credita e só ele lê o link de pagamento", () => {
    expect(
      um(`select has_function_privilege('anon', 'public.fn_otis_creditar_recarga(uuid,text,integer,integer)', 'execute') || '|' ||
                 has_function_privilege('authenticated', 'public.fn_otis_creditar_recarga(uuid,text,integer,integer)', 'execute');`),
    ).toBe("false|false");
    sql(`insert into otis_recarga_checkouts (organization_id, url, expira_em) values ('${ORG}', 'https://x', now());`);
    for (const papel of ["anon", "authenticated"]) {
      expect(() => sql(`set role ${papel}; select 1 from otis_recarga_checkouts;`)).toThrow(/permission denied/);
      expect(() => sql(`set role ${papel}; delete from otis_recarga_checkouts;`)).toThrow(/permission denied/);
    }
  });
});
