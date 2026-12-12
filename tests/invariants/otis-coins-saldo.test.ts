/**
 * O SALDO DE OTIS COINS (migration 0728), num Postgres real com o baseline:
 * a assinatura concede a franquia, cada chamada cobrada debita uma vez, a virada
 * zera a franquia e preserva a recarga, e uma organização não alcança a outra.
 */
import { randomUUID } from "node:crypto";

import { beforeAll, describe, expect, it } from "vitest";

import { sql } from "./psql-transporte";

const ORG_A = randomUUID();
const ORG_B = randomUUID();
const ORG_ISENTA = randomUUID();
const USUARIO_A = randomUUID();
const PEQUENO = randomUUID();
const GRANDE = randomUUID();

const ultimaLinha = (saida: string) => saida.split("\n").filter(Boolean).at(-1) ?? "";

/** "franquia|recarga", ou "" quando a organização não tem saldo (isenta). */
const saldo = (org: string) =>
  ultimaLinha(sql(`select coalesce((select franquia_coins || '|' || recarga_coins from otis_saldos where organization_id = '${org}'), '');`));

const cobrar = (org: string, coins: number, job: string | null = null) =>
  sql(`insert into llm_calls (organization_id, job_id, purpose, provider, model, coins)
       values ('${org}', ${job ? `'${job}'` : "null"}, 'agent_turn', 'openai', 'm', ${coins});`);

beforeAll(() => {
  sql(`
    insert into auth.users (id, email) values ('${USUARIO_A}', 'otis-${USUARIO_A}@invariant.test');
    insert into organizations (id, slug, legal_name, display_name) values
      ('${ORG_A}', 'otis-a-${ORG_A}', 'Otis A', 'Otis A'),
      ('${ORG_B}', 'otis-b-${ORG_B}', 'Otis B', 'Otis B'),
      ('${ORG_ISENTA}', 'otis-i-${ORG_ISENTA}', 'Isenta', 'Isenta');
    insert into user_organizations (user_id, organization_id, role, accepted_at)
      values ('${USUARIO_A}', '${ORG_A}', 'admin', now());
    insert into cobranca_planos (id, nome, preco_cents, intervalo, franquia_coins) values
      ('${PEQUENO}', 'Teste pequeno', 1000, 'mes', 100),
      ('${GRANDE}', 'Teste grande', 2000, 'mes', 300);
    insert into cobranca_assinaturas (organization_id, plano_id) values
      ('${ORG_A}', '${PEQUENO}'), ('${ORG_B}', '${PEQUENO}');
  `);
});

describe("saldo de Otis Coins", () => {
  it("assinar concede a franquia; sem assinatura não há saldo e a chamada passa", () => {
    expect(saldo(ORG_A)).toBe("100|0");
    cobrar(ORG_ISENTA, 5);
    expect(saldo(ORG_ISENTA)).toBe("");
  });

  it("debita uma vez por job, só da própria organização", () => {
    const job = randomUUID();
    sql(`insert into job_queue (id, organization_id, kind) values ('${job}', '${ORG_A}', 'watchdog');`);
    cobrar(ORG_A, 5, job);
    cobrar(ORG_A, 5, job); // retry
    expect(saldo(ORG_A)).toBe("95|0");
    expect(saldo(ORG_B)).toBe("100|0");
  });

  it("upgrade soma a diferença; downgrade não retira; repetir não concede de novo", () => {
    const trocar = (plano: string) => sql(`update cobranca_assinaturas set plano_id = '${plano}' where organization_id = '${ORG_A}';`);
    trocar(GRANDE);
    expect(saldo(ORG_A)).toBe("295|0");
    trocar(PEQUENO);
    trocar(GRANDE);
    expect(saldo(ORG_A)).toBe("295|0");
  });

  it("gasta a franquia antes da recarga e nunca fica negativo", () => {
    sql(`update otis_saldos set franquia_coins = 3, recarga_coins = 10 where organization_id = '${ORG_B}';`);
    cobrar(ORG_B, 5);
    expect(saldo(ORG_B)).toBe("0|8");
    cobrar(ORG_B, 20);
    expect(saldo(ORG_B)).toBe("0|0");
  });

  it("a virada renova a franquia, preserva a recarga e não repete", () => {
    sql(`update otis_saldos set franquia_coins = 7, recarga_coins = 40, ciclo_inicio = now() - interval '40 days'
          where organization_id = '${ORG_B}';`);
    sql("select fn_otis_virar_ciclos();");
    expect(saldo(ORG_B)).toBe("100|40");
    cobrar(ORG_B, 1);
    sql("select fn_otis_virar_ciclos();");
    expect(saldo(ORG_B)).toBe("99|40");
    expect(ultimaLinha(sql(`select coins from otis_movimentos where organization_id = '${ORG_B}' and tipo = 'expurgo_de_ciclo';`))).toBe("-7");
  });

  it("a pessoa de A lê o saldo de A e nada de B, e não escreve", () => {
    const como = `set role authenticated; select set_config('request.jwt.claims', '{"sub":"${USUARIO_A}","role":"authenticated"}', false);`;
    // controle: B tem saldo e movimento, senão o zero abaixo seria um banco vazio.
    expect(saldo(ORG_B)).not.toBe("");
    expect(ultimaLinha(sql(`select count(*) > 0 from otis_movimentos where organization_id = '${ORG_B}';`))).toBe("t");
    expect(ultimaLinha(sql(`${como} select string_agg(organization_id::text, ',') from otis_saldos;`))).toBe(ORG_A);
    expect(ultimaLinha(sql(`${como} select count(*) > 0 from otis_movimentos where organization_id = '${ORG_A}';`))).toBe("t");
    expect(ultimaLinha(sql(`${como} select count(*) from otis_movimentos where organization_id = '${ORG_B}';`))).toBe("0");
    expect(() => sql(`${como} update otis_saldos set recarga_coins = 999;`)).toThrow(/permission denied/);
    for (const tabela of ["otis_saldos", "otis_movimentos"]) {
      expect(() => sql(`set role anon; select 1 from ${tabela};`)).toThrow(/permission denied/);
    }
  });

  it("ninguém de fora executa as funções do saldo", () => {
    for (const fn of ["fn_otis_conceder_franquia(uuid)", "fn_otis_virar_ciclos()"]) {
      expect(
        ultimaLinha(sql(`select has_function_privilege('anon', 'public.${fn}', 'execute') || '|' ||
                                has_function_privilege('authenticated', 'public.${fn}', 'execute');`)),
      ).toBe("false|false");
    }
  });

  it("cancelar a assinatura e apagá-la torna a organização isenta", () => {
    sql(`delete from cobranca_assinaturas where organization_id = '${ORG_A}';`);
    expect(saldo(ORG_A)).toBe("");
  });
});
