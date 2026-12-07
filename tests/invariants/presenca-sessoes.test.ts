/**
 * Presença global (migration 0722) contra o banco real.
 *
 * Prova: o escritor único (`fn_presenca_definir`) e a varredura
 * (`fn_presenca_expirar`) produzem as sessões que o histórico e o dashboard
 * leem; `is_available` acompanha o status nos dois sentidos; a tabela de
 * sessões não vaza entre organizações e ninguém do PostgREST escreve nela.
 */
import { beforeAll, describe, expect, it } from "vitest";

import {
  countAs,
  lastLine,
  seedGov,
  sql,
  GOV_ORG as org,
  GOV_AGENT_A as ana,
  GOV_AGENT_B as bruno,
  GOV_VIEWER as viewer,
} from "./gov-helpers";

const OUTRA_ORG = "cccccccc-0000-4000-8000-0000000000f2";
const OUTRO_USER = "cccccccc-1111-4000-8000-0000000000f2";

const definir = (user: string, status: string, motivo: string) =>
  lastLine(sql(`select public.fn_presenca_definir('${org}','${user}','${status}','${motivo}')::text;`));

const estado = (user: string) =>
  lastLine(
    sql(
      `select presence_status||'|'||is_available from attendant_availability where organization_id='${org}' and user_id='${user}';`,
    ),
  );

beforeAll(() => {
  seedGov();
  sql(`
    insert into auth.users (id, email) values ('${OUTRO_USER}', 'presenca-outra@invariant.test') on conflict do nothing;
    insert into public.organizations (id, slug, legal_name, display_name)
      values ('${OUTRA_ORG}', 'presenca-outra', 'Outra', 'Outra') on conflict do nothing;
    insert into public.user_organizations (user_id, organization_id, role, accepted_at)
      values ('${OUTRO_USER}', '${OUTRA_ORG}', 'agent', now()) on conflict do nothing;
    delete from public.attendant_availability where organization_id in ('${org}','${OUTRA_ORG}');
    delete from public.presence_sessions where organization_id in ('${org}','${OUTRA_ORG}');
  `);
});

describe("presença global", () => {
  it("online → ausente → online → offline é UMA sessão, com tempo ausente", () => {
    expect(definir(ana, "online", "login")).toContain('"changed": true');
    expect(estado(ana)).toBe("online|true");

    expect(definir(ana, "ausente", "inatividade")).toContain('"changed": true');
    expect(estado(ana)).toBe("ausente|false");
    // 2 min de ausência simulados recuando o carimbo.
    sql(`update attendant_availability set away_since = now() - interval '2 minutes'
          where organization_id='${org}' and user_id='${ana}';`);

    definir(ana, "online", "manual");
    definir(ana, "offline", "manual");
    expect(estado(ana)).toBe("offline|false");

    const linhas = sql(
      `select count(*)||'|'||bool_and(ended_at is not null)||'|'||min(away_seconds)||'|'||min(ended_reason)
         from presence_sessions where organization_id='${org}' and user_id='${ana}';`,
    );
    const [n, fechada, ausente, motivo] = lastLine(linhas).split("|");
    expect(n).toBe("1");
    expect(fechada).toBe("true");
    expect(Number(ausente)).toBeGreaterThanOrEqual(119);
    expect(motivo).toBe("manual");
  });

  it("entrada não religa quem saiu de propósito; login religa", () => {
    expect(definir(ana, "online", "entrada")).toContain('"changed": false');
    expect(estado(ana)).toBe("offline|false");
    expect(definir(ana, "online", "login")).toContain('"changed": true');
    definir(ana, "offline", "logout");
    expect(definir(ana, "online", "entrada")).toContain('"changed": true');
  });

  it("ausente só a partir de online", () => {
    definir(bruno, "offline", "manual");
    expect(definir(bruno, "ausente", "inatividade")).toContain('"changed": false');
  });

  it("escritor antigo de is_available leva a presença junto", () => {
    sql(`update attendant_availability set is_available = true
          where organization_id='${org}' and user_id='${bruno}';`);
    expect(estado(bruno)).toBe("online|true");
  });

  it("a varredura fecha a sessão no horário do último sinal", () => {
    definir(bruno, "online", "manual");
    // Sessão aberta há 30 min, último sinal há 20: o sinal vem DEPOIS do início.
    sql(`update attendant_availability set last_heartbeat_at = now() - interval '20 minutes'
          where organization_id='${org}' and user_id='${bruno}';
         update presence_sessions set started_at = now() - interval '30 minutes'
          where organization_id='${org}' and user_id='${bruno}' and ended_at is null;`);
    expect(Number(lastLine(sql(`select public.fn_presenca_expirar();`)))).toBeGreaterThanOrEqual(1);
    expect(estado(bruno)).toBe("offline|false");
    const r = lastLine(
      sql(`select ended_reason||'|'||(ended_at < now() - interval '15 minutes')
             from presence_sessions where organization_id='${org}' and user_id='${bruno}'
             order by started_at desc limit 1;`),
    );
    expect(r).toBe("expirou|true");
  });

  it("sessões não vazam entre organizações", () => {
    sql(`select public.fn_presenca_definir('${OUTRA_ORG}','${OUTRO_USER}','online','login');`);
    expect(countAs(ana, `select count(*) from presence_sessions where organization_id='${OUTRA_ORG}';`)).toBe(0);
    expect(countAs(OUTRO_USER, `select count(*) from presence_sessions where organization_id='${org}';`)).toBe(0);
    expect(countAs(OUTRO_USER, `select count(*) from presence_sessions where organization_id='${OUTRA_ORG}';`)).toBe(1);
  });

  it("ninguém do PostgREST escreve em presence_sessions", () => {
    const privs = sql(`
      select count(*) from information_schema.role_table_grants
       where table_schema='public' and table_name='presence_sessions'
         and grantee in ('anon','authenticated','service_role','PUBLIC')
         and privilege_type in ('INSERT','UPDATE','DELETE','TRUNCATE');`);
    expect(lastLine(privs)).toBe("0");
  });

  it("anon não executa as funções novas; definir pela outra pessoa exige gestor", () => {
    const anon = sql(`
      select has_function_privilege('anon','public.fn_presenca_definir(uuid,uuid,text,text)','execute')
        ||'|'||has_function_privilege('anon','public.fn_presenca_expirar()','execute')
        ||'|'||has_function_privilege('authenticated','public.fn_presenca_expirar()','execute');`);
    expect(lastLine(anon)).toBe("false|false|false");

    expect(() =>
      sql(`set role authenticated;
           select set_config('request.jwt.claims','{"sub":"${ana}"}',false);
           select public.fn_presenca_definir('${org}','${bruno}','online','manual');`),
    ).toThrow(/presenca_proibida/);
    expect(() =>
      sql(`select public.fn_presenca_definir('${org}','${viewer}','online','login');`),
    ).toThrow(/presenca_sem_membro/);
  });
});
