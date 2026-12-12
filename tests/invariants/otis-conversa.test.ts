/**
 * A conversa com o Otis (migration 0734): é de UMA pessoa, e não é atendimento.
 *
 * As duas metades num arquivo de propósito: quem mexer na cerca precisa ver o
 * vazamento e a exclusão reprovarem juntos.
 */
import { beforeAll, describe, expect, it } from "vitest";

import {
  GOV_ADMIN,
  GOV_AGENT_A,
  GOV_AGENT_B,
  GOV_CONV_UNASSIGNED,
  GOV_MANAGER,
  GOV_ORG,
  GOV_VIEWER,
  countAs,
  lastLine,
  seedGov,
  sql,
  writeCountAs,
} from "./gov-helpers";

const OUTRA_ORG = "eeeeeeee-0000-4000-8000-000000000001";
const DE_FORA = "eeeeeeee-1111-4000-8000-000000000001";

let doAgente = "";
let doGerente = "";
let deFora = "";

const abrir = (org: string, user: string) =>
  lastLine(sql(`select conversation_id from public.fn_otis_conversa('${org}', '${user}');`));
const um = (q: string) => lastLine(sql(q));

function mensagem(conv: string, direcao: "inbound" | "outbound", autor: string | null, id: string) {
  sql(`
    insert into public.messages
      (organization_id, conversation_id, channel_session_id, contact_id, external_id, type, direction, status, sent_via, sent_by_user_id, body, sent_at)
    select organization_id, id, channel_session_id, contact_id, '${id}', 'text', '${direcao}',
           '${direcao === "inbound" ? "received" : "sent"}', '${autor ? "user" : "system"}',
           ${autor ? `'${autor}'` : "null"}, 'segredo ${id}', now()
      from public.conversations where id = '${conv}';
  `);
}

beforeAll(() => {
  seedGov();
  sql(`
    insert into public.organizations(id, legal_name, display_name, slug)
      values ('${OUTRA_ORG}', 'Outra Otis', 'Outra Otis', 'outra-otis') on conflict do nothing;
    insert into auth.users(id, email) values ('${DE_FORA}', 'otis-fora@invariant.test') on conflict do nothing;
    insert into public.user_organizations(organization_id, user_id, role)
      values ('${OUTRA_ORG}', '${DE_FORA}', 'admin') on conflict do nothing;
    -- 'own': o atendente não vê conversa sem responsável, e ainda assim tem de ver a dele.
    update public.organizations set settings = jsonb_set(coalesce(settings, '{}'), '{visibility_mode}', '"own"')
      where id = '${GOV_ORG}';
  `);
  doAgente = abrir(GOV_ORG, GOV_AGENT_A);
  doGerente = abrir(GOV_ORG, GOV_MANAGER);
  deFora = abrir(OUTRA_ORG, DE_FORA);
  mensagem(doAgente, "outbound", GOV_AGENT_A, "otis-pergunta-1");
  mensagem(doAgente, "inbound", null, "otis-resposta:1");
});

describe("provisionamento", () => {
  it("uma conversa por usuário, um canal por organização, e repetir não duplica", () => {
    expect(abrir(GOV_ORG, GOV_AGENT_A)).toBe(doAgente);
    expect(doGerente).not.toBe(doAgente);
    expect(um(`select count(*) from public.channel_sessions where organization_id='${GOV_ORG}' and provider='otis';`)).toBe("1");
    expect(um(`select count(*) from public.contacts where organization_id='${GOV_ORG}' and kind='otis';`)).toBe("2");
  });

  it("quem não é membro não ganha conversa, e a sessão não chama a função", () => {
    expect(() => abrir(GOV_ORG, DE_FORA)).toThrow(/otis_usuario_fora_da_organizacao/);
    expect(() =>
      sql(`set role authenticated; select * from public.fn_otis_conversa('${GOV_ORG}', '${GOV_AGENT_A}');`),
    ).toThrow(/permission denied/);
  });
});

describe("privacidade", () => {
  const conversas = () => `select count(*) from public.conversations where id='${doAgente}';`;
  const mensagens = () => `select count(*) from public.messages where conversation_id='${doAgente}';`;

  it("o dono lê a própria conversa e as mensagens", () => {
    expect(countAs(GOV_AGENT_A, conversas())).toBe(1);
    expect(countAs(GOV_AGENT_A, mensagens())).toBe(2);
  });

  it.each([
    ["outro atendente", GOV_AGENT_B],
    ["gerente", GOV_MANAGER],
    ["administrador", GOV_ADMIN],
    ["leitor", GOV_VIEWER],
    ["administrador de outra organização", DE_FORA],
  ])("%s não lê, não altera, não apaga e não escreve nela", (_quem, user) => {
    expect(countAs(user, conversas())).toBe(0);
    expect(countAs(user, mensagens())).toBe(0);
    // A busca por texto passa pela mesma RLS.
    expect(countAs(user, `select count(*) from public.messages where body like 'segredo otis-%';`)).toBe(0);
    expect(writeCountAs(user, `update public.messages set body='x' where conversation_id='${doAgente}'`)).toBe(0);
    expect(writeCountAs(user, `delete from public.messages where conversation_id='${doAgente}'`)).toBe(0);
    expect(writeCountAs(user, `update public.conversations set status='closed' where id='${doAgente}'`)).toBe(0);
    expect(
      writeCountAs(
        user,
        `insert into public.messages (organization_id, conversation_id, channel_session_id, contact_id, type, direction, status, body)
         select '${GOV_ORG}', '${doAgente}', s.id, c.id, 'text', 'inbound', 'received', 'intruso'
           from public.channel_sessions s, public.contacts c
          where s.organization_id='${GOV_ORG}' and s.provider='otis'
            and c.organization_id='${GOV_ORG}' and c.kind='otis' limit 1`,
      ),
    ).toBe(0);
  });

  describe("o dono gravado na mensagem não se forja", () => {
    const inserir = (conv: string, dono: string, id: string) =>
      `insert into public.messages (organization_id, conversation_id, channel_session_id, contact_id, external_id, type, direction, status, body, otis_user_id)
       select organization_id, id, channel_session_id, contact_id, '${id}', 'text', 'inbound', 'received', 'forja', ${dono}
         from public.conversations where id = '${conv}'`;
    // Como superusuário: o intruso não enxerga a conversa alheia para fazer o select.
    const alvo = () =>
      um(`select channel_session_id || ',' || contact_id from public.conversations where id='${doAgente}';`).split(",");
    const donoDe = (externalId: string) =>
      um(`select coalesce(otis_user_id::text, 'nulo') from public.messages where external_id='${externalId}';`);

    it("toda mensagem da conversa carrega o dono dela", () => {
      expect(um(`select count(*) from public.messages where conversation_id='${doAgente}' and otis_user_id is distinct from '${GOV_AGENT_A}';`)).toBe("0");
    });

    it.each([["nulo", () => "null"], ["o próprio id", () => `'${GOV_ADMIN}'`]])(
      "outro membro inserindo na conversa alheia com dono %s é recusado",
      (_caso, dono) => {
        const [canal, contato] = alvo();
        expect(
          writeCountAs(
            GOV_ADMIN,
            `insert into public.messages (organization_id, conversation_id, channel_session_id, contact_id, type, direction, status, body, otis_user_id)
             values ('${GOV_ORG}', '${doAgente}', '${canal}', '${contato}', 'text', 'inbound', 'received', 'forja', ${dono()})`,
          ),
        ).toBe(0);
      },
    );

    it("em conversa de cliente o dono forjado vira nulo, no insert e no update", () => {
      sql(inserir(GOV_CONV_UNASSIGNED, `'${GOV_ADMIN}'`, "forja-cliente") + ";");
      expect(donoDe("forja-cliente")).toBe("nulo");
      sql(`update public.messages set otis_user_id='${GOV_ADMIN}' where external_id='forja-cliente';`);
      expect(donoDe("forja-cliente")).toBe("nulo");
    });

    it("não se tira o dono de uma mensagem para abri-la aos outros", () => {
      sql(`update public.messages set otis_user_id=null where external_id='otis-pergunta-1';`);
      expect(donoDe("otis-pergunta-1")).toBe(GOV_AGENT_A);
    });

    it("outro membro não move mensagem de cliente para dentro da conversa alheia", () => {
      sql(inserir(GOV_CONV_UNASSIGNED, "null", "forja-mover") + ";");
      expect(
        writeCountAs(GOV_ADMIN, `update public.messages set conversation_id='${doAgente}' where external_id='forja-mover'`),
      ).toBe(0);
    });
  });

  it("uma organização não lê a conversa da outra", () => {
    expect(countAs(GOV_ADMIN, `select count(*) from public.conversations where id='${deFora}';`)).toBe(0);
    expect(countAs(DE_FORA, `select count(*) from public.conversations where id='${deFora}';`)).toBe(1);
  });

  it("a sessão não marca a conversa de um cliente como sendo dela", () => {
    expect(() =>
      sql(`
        set role authenticated;
        select set_config('request.jwt.claims', '{"sub":"${GOV_ADMIN}"}', false);
        update public.conversations set otis_user_id='${GOV_ADMIN}' where id='${GOV_CONV_UNASSIGNED}';
      `),
    ).toThrow(/otis_user_id_so_pelo_servidor/);
  });
});

describe("não é atendimento", () => {
  it("só a pergunta vira evento, sem o texto; nada de message.*", () => {
    expect(
      um(`select coalesce(string_agg(distinct event_type, ','), '') from public.event_log
           where organization_id='${GOV_ORG}' and payload->>'conversation_id'='${doAgente}';`),
    ).toBe("otis.mensagem_enviada");
    expect(um(`select count(*) from public.event_log where payload::text like '%segredo otis-%';`)).toBe("0");
  });

  it("sem demanda, sem lead, sem pedido de roteamento e nunca no automático", () => {
    expect(um(`select count(*) from public.demanda_conversas where conversation_id='${doAgente}';`)).toBe("0");
    expect(
      um(`select count(*) from public.crm_leads l join public.contacts c on c.id=l.contact_id where c.kind='otis';`),
    ).toBe("0");
    expect(
      um(`select count(*) from public.event_log where event_type='conversation.routing_requested' and entity_id='${doAgente}';`),
    ).toBe("0");
    expect(um(`select public.comando_da_conversa(c) from public.conversations c where id='${doAgente}';`)).not.toBe(
      "automatico",
    );
  });

  it("ninguém assume nem transfere", () => {
    expect(() =>
      sql(`update public.conversations set assigned_to_user_id='${GOV_AGENT_B}', assignee_kind='user' where id='${doAgente}';`),
    ).toThrow(/conversations_otis_check/);
    expect(() => sql(`update public.conversations set is_group=false where id='${doAgente}';`)).toThrow(
      /conversations_otis_check/,
    );
  });

  it("saldo zero de Otis Coins não a silencia", () => {
    sql(`insert into public.otis_saldos(organization_id, franquia_coins, recarga_coins)
           values ('${GOV_ORG}', 0, 0) on conflict (organization_id) do update set franquia_coins=0, recarga_coins=0;`);
    expect(um(`select public.fn_otis_silenciar('${GOV_ORG}', '${doAgente}');`)).toBe("f");
    sql(`delete from public.otis_saldos where organization_id='${GOV_ORG}';`);
  });

  it("o canal não conta como canal do cliente (nasce arquivado)", () => {
    expect(
      um(`select count(*) from public.channel_sessions where provider='otis' and archived_at is null;`),
    ).toBe("0");
  });

  it("a métrica de atrito não conta as mensagens dela, nem para o dono", () => {
    const ler = () =>
      um(`
        set role authenticated;
        select set_config('request.jwt.claims', '{"sub":"${GOV_AGENT_A}"}', false);
        select (public.fn_atrito_metrics('${GOV_ORG}', now() - interval '1 day', now() + interval '1 day')
                -> 'empresa' ->> 'envios_humano_no_sistema');
      `);
    const antes = ler();
    mensagem(doAgente, "outbound", GOV_AGENT_A, "otis-pergunta-2");
    expect(ler()).toBe(antes);
  });

  it("a mesma resposta não entra duas vezes", () => {
    expect(() => mensagem(doAgente, "inbound", null, "otis-resposta:1")).toThrow(/messages_org_external_id_unique/);
  });
});
