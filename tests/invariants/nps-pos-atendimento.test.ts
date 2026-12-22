/**
 * NPS pós-atendimento (migration 0760).
 *
 * O risco do módulo está no banco: a resposta do cliente ("9") chega DEPOIS do
 * fechamento e, sem a captura, reabriria a conversa e acordaria a IA. Aqui se
 * prova, com Postgres de verdade, que a nota é capturada sem reabrir, que
 * qualquer outra coisa expira a pesquisa e reabre normalmente, e que o
 * intervalo por contato só conta RESPOSTA.
 */
import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import casos from "@/lib/nps/casos-de-resposta.json";
import { GOV_AGENT_A, GOV_ORG, GOV_SESSION, seedGov, sql } from "./gov-helpers";

const pool = new pg.Pool({
  connectionString: `postgresql://postgres:postgres@127.0.0.1:${process.env.TEST_DB_PORT ?? 54329}/postgres`,
  max: 4,
});

// Segunda organização: o resumo e as candidatas de uma não enxergam a outra.
const ORG_B = "0760bbbb-0000-4000-8000-000000000001";

type Conv = { id: string; contact: string; revision: number };

async function novaConversaFechada(opts: { humano?: boolean } = {}): Promise<Conv> {
  const contact = randomUUID();
  await pool.query(
    `insert into contacts(id,organization_id,display_name,phone_number) values($1,$2,'Cliente NPS',$3)`,
    [contact, GOV_ORG, "+55119" + String(Math.floor(Math.random() * 1e8)).padStart(8, "0")],
  );
  const id = randomUUID();
  await pool.query(
    `insert into conversations(id,organization_id,contact_id,channel_session_id,status,channel)
     values($1,$2,$3,$4,'open','whatsapp')`,
    [id, GOV_ORG, contact, GOV_SESSION],
  );
  const msg = (direction: "inbound" | "outbound", via: string, by: string | null) =>
    pool.query(
      `insert into messages(id,organization_id,conversation_id,channel_session_id,contact_id,type,direction,status,sent_via,sent_by_user_id,body,sent_at)
       values($1,$2,$3,$4,$5,'text',$6,$7,$8,$9,'Oi',clock_timestamp())`,
      [randomUUID(), GOV_ORG, id, GOV_SESSION, contact, direction, direction === "inbound" ? "received" : "sent", via, by],
    );
  await msg("inbound", "ai", null);
  await pool.query("select fn_mark_conversation_message($1,'inbound','Oi',clock_timestamp())", [id]);
  await msg("outbound", opts.humano === false ? "ai" : "user", opts.humano === false ? null : GOV_AGENT_A);
  const c = (await pool.query("select service_revision from conversations where id=$1", [id])).rows[0];
  const fechada = (
    await pool.query("select service_revision from fn_service_status($1,$2,'closed',$3)", [GOV_ORG, id, c.service_revision])
  ).rows[0];
  return { id, contact, revision: Number(fechada.service_revision) };
}

async function pesquisa(c: Conv, over: { estado?: string; prazoSql?: string } = {}): Promise<string> {
  const id = randomUUID();
  await pool.query(
    `insert into nps_pesquisas(id,organization_id,conversation_id,contact_id,service_revision,tipo_atendimento,
       atendente_user_id,channel_session_id,estado,enviada_em,prazo_ate)
     values($1,$2,$3,$4,$5,'humano',$6,$7,$8,now()-interval '1 minute',${over.prazoSql ?? "now()+interval '1 day'"})`,
    [id, GOV_ORG, c.id, c.contact, c.revision, GOV_AGENT_A, GOV_SESSION, over.estado ?? "aguardando_nota"],
  );
  return id;
}

async function responde(c: Conv, body: string, externalId?: string): Promise<string> {
  const id = randomUUID();
  await pool.query(
    `insert into messages(id,organization_id,conversation_id,channel_session_id,contact_id,type,direction,status,sent_via,body,external_id,sent_at)
     values($1,$2,$3,$4,$5,'text','inbound','received','ai',$6,$7,clock_timestamp())`,
    [id, GOV_ORG, c.id, GOV_SESSION, c.contact, body, externalId ?? null],
  );
  return id;
}

/** Recua o atendimento todo: fechado há 5 min, com as mensagens dentro dele. */
async function fechadaHa5Min(c: Conv) {
  await pool.query("update messages set sent_at = sent_at - interval '10 minutes' where conversation_id=$1", [c.id]);
  await pool.query(
    "update conversations set service_started_at = now()-interval '20 minutes', last_inbound_at = now()-interval '10 minutes', service_closed_at = now()-interval '5 minutes' where id=$1",
    [c.id],
  );
}

const conversa = async (c: Conv) =>
  (await pool.query("select status, service_revision from conversations where id=$1", [c.id])).rows[0];
const nps = async (id: string) => (await pool.query("select * from nps_pesquisas where id=$1", [id])).rows[0];
const recebidos = async (msgId: string) =>
  (
    await pool.query(
      `select count(*)::int n from event_log e where e.organization_id=$1 and e.event_type='message.received' and to_jsonb(e)::text like '%'||$2||'%'`,
      [GOV_ORG, msgId],
    )
  ).rows[0].n as number;

beforeAll(async () => {
  seedGov();
  sql(`insert into public.organizations (id, slug, legal_name, display_name)
         values ('${ORG_B}', 'nps-b', 'NPS B', 'NPS B') on conflict do nothing;`);
  await pool.query(
    `insert into nps_configuracoes(organization_id, habilitada, habilitada_em, atraso_minutos) values($1,true,now()-interval '1 year',1)
     on conflict (organization_id) do update set habilitada=true, habilitada_em=excluded.habilitada_em, publico='humano', atraso_minutos=1`,
    [GOV_ORG],
  );
});
afterAll(async () => {
  await pool.end();
});

describe("reconhecer a nota na frase", () => {
  it("o SQL e o TypeScript leem a MESMA tabela de casos", async () => {
    for (const c of casos) {
      const r = (await pool.query("select public.fn_nps_interpretar_resposta($1) r", [c.texto])).rows[0].r;
      expect(r === null ? null : { nota: r.nota, resto: r.resto }, JSON.stringify(c.texto)).toEqual(
        c.nota === null ? null : { nota: c.nota, resto: c.resto },
      );
    }
  });
});

describe("a nota não reabre a conversa", () => {
  it('"9" é registrada, a conversa segue fechada e ninguém recebe message.received', async () => {
    const c = await novaConversaFechada();
    const p = await pesquisa(c);
    const m = await responde(c, "9");
    expect(await conversa(c)).toMatchObject({ status: "closed", service_revision: String(c.revision) });
    const r = await nps(p);
    expect(r).toMatchObject({ estado: "respondida", nota: 9 });
    expect((await pool.query("select metadata from messages where id=$1", [m])).rows[0].metadata.nps).toMatchObject({
      pesquisa_id: p,
      papel: "nota",
    });
    expect(await recebidos(m)).toBe(0);
    const ev = await pool.query(
      `select count(*)::int n from event_log e where e.organization_id=$1 and e.event_type='nps.resposta_registrada' and to_jsonb(e)::text like '%'||$2||'%'`,
      [GOV_ORG, p],
    );
    expect(ev.rows[0].n).toBe(1);
  });

  it("o carimbo do TypeScript (fn_mark_conversation_message) não conta a nota como mensagem a responder", async () => {
    const c = await novaConversaFechada();
    await pesquisa(c);
    const antes = (await pool.query("select unread_count_for_assignee u, awaiting_since a, last_message_preview p, last_inbound_at l from conversations where id=$1", [c.id])).rows[0];
    const m = await responde(c, "9");
    const at = (await pool.query("select sent_at from messages where id=$1", [m])).rows[0].sent_at;
    await pool.query("select fn_mark_conversation_message($1,'inbound','9',$2)", [c.id, at]);
    const depois = (await pool.query("select unread_count_for_assignee u, awaiting_since a, last_message_preview p, last_inbound_at l, status from conversations where id=$1", [c.id])).rows[0];
    expect(depois).toMatchObject({ u: antes.u, a: antes.a, p: antes.p, status: "closed" });
    expect(new Date(depois.l).getTime()).toBeGreaterThan(new Date(antes.l).getTime());
  });

  it('"10, porque vocês são simpáticos" grava a nota e o motivo de uma vez', async () => {
    const c = await novaConversaFechada();
    const p = await pesquisa(c);
    await responde(c, "10, porque vocês são simpáticos");
    expect(await nps(p)).toMatchObject({ estado: "respondida", nota: 10, motivo: "porque vocês são simpáticos" });
    expect((await conversa(c)).status).toBe("closed");
  });

  it("nota abaixo do limiar pede o motivo; o motivo também não reabre", async () => {
    const c = await novaConversaFechada();
    const p = await pesquisa(c);
    await responde(c, "3");
    expect(await nps(p)).toMatchObject({ estado: "aguardando_motivo", nota: 3 });
    const m = await responde(c, "demorou demais para me responder");
    expect(await nps(p)).toMatchObject({ estado: "respondida", motivo: "demorou demais para me responder" });
    expect((await conversa(c)).status).toBe("closed");
    expect(await recebidos(m)).toBe(0);
  });

  it("reentrega da mesma mensagem (23505) não vira o motivo", async () => {
    const c = await novaConversaFechada();
    const p = await pesquisa(c);
    await responde(c, "3", "NPS-DUP-" + c.id);
    await expect(responde(c, "3", "NPS-DUP-" + c.id)).rejects.toMatchObject({ code: "23505" });
    expect(await nps(p)).toMatchObject({ estado: "aguardando_motivo", motivo: null });
  });
});

describe("qualquer outra coisa expira a pesquisa e reabre", () => {
  it('"Quanto é o iphone 14?" na etapa da nota', async () => {
    const c = await novaConversaFechada();
    const p = await pesquisa(c);
    const m = await responde(c, "Quanto é o iphone 14?");
    expect(await nps(p)).toMatchObject({ estado: "expirada", expirada_por: "outra_mensagem" });
    expect((await conversa(c)).status).not.toBe("closed");
    expect(await recebidos(m)).toBe(1);
  });

  it('"10, e quanto é o iphone 14?" não vale como nota', async () => {
    const c = await novaConversaFechada();
    const p = await pesquisa(c);
    await responde(c, "10, e quanto é o iphone 14?");
    expect(await nps(p)).toMatchObject({ estado: "expirada", nota: null });
    expect((await conversa(c)).status).not.toBe("closed");
  });

  it("pergunta na etapa do motivo expira e reabre; a nota já dada fica", async () => {
    const c = await novaConversaFechada();
    const p = await pesquisa(c, { estado: "aguardando_motivo" });
    await pool.query("update nps_pesquisas set nota=2, nota_em=now() where id=$1", [p]);
    await responde(c, "e o prazo de entrega?");
    expect(await nps(p)).toMatchObject({ estado: "expirada", expirada_por: "outra_mensagem", nota: 2 });
    expect((await conversa(c)).status).not.toBe("closed");
  });

  it("resposta fora do prazo segue o fluxo normal", async () => {
    const c = await novaConversaFechada();
    const p = await pesquisa(c, { prazoSql: "now()-interval '1 second'" });
    await responde(c, "9");
    expect(await nps(p)).toMatchObject({ estado: "expirada", expirada_por: "prazo" });
    expect((await conversa(c)).status).not.toBe("closed");
  });

  it("conversa reaberta por outro caminho: a pesquisa velha não captura a mensagem", async () => {
    const c = await novaConversaFechada();
    const p = await pesquisa(c);
    await pool.query("select fn_service_status($1,$2,'open',null)", [GOV_ORG, c.id]);
    await responde(c, "9");
    expect(await nps(p)).toMatchObject({ estado: "expirada", expirada_por: "revisao_mudou", nota: null });
  });
});

describe("uma pesquisa por atendimento", () => {
  it("o unique (conversa, revisão) recusa a segunda", async () => {
    const c = await novaConversaFechada();
    await pesquisa(c);
    await expect(pesquisa(c)).rejects.toMatchObject({ code: "23505" });
  });
});

describe("quem recebe a pesquisa (fn_nps_candidatas)", () => {
  const candidatas = async () =>
    (await pool.query("select * from fn_nps_candidatas(500) where organization_id=$1", [GOV_ORG])).rows;

  it("encerrada, atendida por pessoa e com o cliente tendo escrito: é candidata", async () => {
    const c = await novaConversaFechada();
    await fechadaHa5Min(c);
    const r = (await candidatas()).find((x) => x.conversation_id === c.id);
    expect(r).toMatchObject({ tipo_atendimento: "humano", atendente_user_id: GOV_AGENT_A });
  });

  it("atendimento só da IA fica de fora no público 'humano'", async () => {
    const c = await novaConversaFechada({ humano: false });
    await fechadaHa5Min(c);
    expect((await candidatas()).some((x) => x.conversation_id === c.id)).toBe(false);
  });

  it("contato bloqueado nunca recebe", async () => {
    const c = await novaConversaFechada();
    await fechadaHa5Min(c);
    await pool.query("update contacts set is_blocked=true where id=$1", [c.contact]);
    expect((await candidatas()).some((x) => x.conversation_id === c.id)).toBe(false);
  });

  it("só a RESPOSTA consome o intervalo: expirada volta, respondida segura", async () => {
    const c = await novaConversaFechada();
    await fechadaHa5Min(c);
    // pesquisa de um atendimento ANTERIOR do mesmo contato, ignorada pelo cliente
    const antiga = await pesquisa({ ...c, revision: c.revision - 1 }, { estado: "expirada" });
    expect((await candidatas()).some((x) => x.conversation_id === c.id)).toBe(true);
    await pool.query("update nps_pesquisas set estado='respondida', nota=8, respondida_em=now() where id=$1", [antiga]);
    expect((await candidatas()).some((x) => x.conversation_id === c.id)).toBe(false);
  });
});

describe("isolamento entre organizações", () => {
  it("as tabelas não têm grant para anon/authenticated", async () => {
    for (const t of ["nps_configuracoes", "nps_pesquisas"]) {
      for (const papel of ["anon", "authenticated"]) {
        const r = await pool.query("select has_table_privilege($1, $2, 'select') ok", [papel, `public.${t}`]);
        expect(r.rows[0].ok, `${papel} em ${t}`).toBe(false);
      }
    }
  });

  it("o resumo de uma organização não enxerga a outra", async () => {
    const c = await novaConversaFechada();
    await pesquisa(c);
    await responde(c, "10");
    const a = (await pool.query("select fn_nps_resumo($1, now()-interval '1 day', now()+interval '1 day') r", [GOV_ORG])).rows[0].r;
    const b = (await pool.query("select fn_nps_resumo($1, now()-interval '1 day', now()+interval '1 day') r", [ORG_B])).rows[0].r;
    expect(a.respondidas).toBeGreaterThan(0);
    expect(b).toMatchObject({ enviadas: 0, respondidas: 0 });
  });

  it("as funções novas não são alcançáveis por anon", async () => {
    for (const f of [
      "fn_nps_interpretar_resposta(text)",
      "fn_nps_candidatas(integer)",
      "fn_nps_resumo(uuid,timestamptz,timestamptz,text)",
    ]) {
      const r = await pool.query("select has_function_privilege('anon', $1, 'execute') ok", [`public.${f}`]);
      expect(r.rows[0].ok, f).toBe(false);
    }
  });
});

describe("LGPD", () => {
  it("anonimizar o contato apaga o motivo e preserva a nota", async () => {
    const c = await novaConversaFechada();
    const p = await pesquisa(c);
    await responde(c, "2");
    await responde(c, "o atendente foi grosseiro com a Maria");
    expect(await nps(p)).toMatchObject({ nota: 2, motivo: "o atendente foi grosseiro com a Maria" });
    await pool.query("update contacts set is_anonymized=true, anonymized_at=now() where id=$1", [c.contact]);
    expect(await nps(p)).toMatchObject({ nota: 2, motivo: "(anonimizado)" });
  });
});
