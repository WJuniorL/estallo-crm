import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

import pg from "pg";
import { afterAll, describe, expect, it } from "vitest";

/**
 * Conversa de WhatsApp única por contato (migration 0725).
 *
 * O bloco de fusão é LIDO da migration em disco, não copiado: uma cópia
 * continuaria verde com a migration quebrada. Para haver duplicata a fundir,
 * o caso derruba o índice novo dentro de uma transação, cria o estado antigo
 * (duas conversas, dois números) e desfaz tudo no fim.
 */
const pool = new pg.Pool({
  connectionString: `postgresql://postgres:postgres@127.0.0.1:${process.env.TEST_DB_PORT ?? 54329}/postgres`,
  max: 2,
});
afterAll(() => pool.end());

const DIR = path.resolve(__dirname, "../../supabase/migrations");
const MIGRATION = readFileSync(
  path.join(DIR, readdirSync(DIR).find((f) => f.includes("_0725_conversa_unica_por_contato"))!),
  "utf8",
);
const FUSAO = MIGRATION.slice(MIGRATION.indexOf("do $$"), MIGRATION.indexOf("end $$;") + "end $$;".length);

type Cliente = pg.PoolClient;

async function org(c: Cliente, rotulo: string) {
  const id = randomUUID();
  await c.query(
    "insert into organizations(id,slug,legal_name,display_name) values($1,$2,$3,$4)",
    [id, `unica-${rotulo}-${id.slice(0, 8)}`, "Unica", "Unica"],
  );
  return id;
}
async function sessao(c: Cliente, orgId: string, provider = "waha") {
  const id = randomUUID();
  await c.query(
    `insert into channel_sessions(id,organization_id,waha_session_name,zernio_account_id,webhook_secret_encrypted,provider)
     values($1,$2,$3,$4,'\\x00'::bytea,$5)`,
    [id, orgId, `unica-${id}`, provider === "waha" ? null : `conta-${id}`, provider],
  );
  return id;
}
async function contato(c: Cliente, orgId: string) {
  const id = randomUUID();
  await c.query("insert into contacts(id,organization_id,display_name) values($1,$2,'Cliente')", [id, orgId]);
  return id;
}
async function conversa(c: Cliente, orgId: string, contact: string, session: string, ultima: string, naoLidas: number) {
  const id = randomUUID();
  await c.query(
    `insert into conversations(id,organization_id,contact_id,channel_session_id,status,last_message_at,unread_count_for_assignee)
     values($1,$2,$3,$4,'open',$5::timestamptz,$6)`,
    [id, orgId, contact, session, ultima, naoLidas],
  );
  return id;
}
async function mensagens(c: Cliente, orgId: string, conv: string, contact: string, session: string, n: number) {
  for (let i = 0; i < n; i++)
    await c.query(
      `insert into messages(id,organization_id,conversation_id,channel_session_id,contact_id,type,direction,status,body)
       values($1,$2,$3,$4,$5,'text','inbound','received','oi')`,
      [randomUUID(), orgId, conv, session, contact],
    );
}

async function emTransacao(fn: (c: Cliente) => Promise<void>) {
  const c = await pool.connect();
  try {
    await c.query("begin");
    await fn(c);
  } finally {
    await c.query("rollback");
    c.release();
  }
}

describe("conversa única por contato (0725)", () => {
  it("funde as duplicatas sem perder mensagem, mantém a conexão de cada uma e não toca a outra organização", async () => {
    await emTransacao(async (c) => {
      await c.query("drop index public.uniq_conversations_1to1_whatsapp_per_contact");
      const a = await org(c, "a");
      const b = await org(c, "b");
      const [s1, s2] = [await sessao(c, a), await sessao(c, a)];
      const sb = await sessao(c, b);
      const x = await contato(c, a);
      const y = await contato(c, b);
      const velha = await conversa(c, a, x, s1, "2026-01-01T10:00:00Z", 2);
      const nova = await conversa(c, a, x, s2, "2026-01-02T10:00:00Z", 3);
      const deB = await conversa(c, b, y, sb, "2026-01-01T10:00:00Z", 1);
      await mensagens(c, a, velha, x, s1, 2);
      await mensagens(c, a, nova, x, s2, 3);
      await mensagens(c, b, deB, y, sb, 4);

      await c.query(FUSAO);
      await c.query(FUSAO); // idempotente
      await c.query(
        `create unique index uniq_conversations_1to1_whatsapp_per_contact
           on public.conversations (organization_id, contact_id) where is_group = false and channel = 'whatsapp'`,
      );

      const convs = await c.query(
        "select id, unread_count_for_assignee, channel_session_id from conversations where organization_id=$1 and contact_id=$2",
        [a, x],
      );
      expect(convs.rows).toEqual([{ id: nova, unread_count_for_assignee: 5, channel_session_id: s2 }]);
      const msgs = await c.query(
        "select channel_session_id, count(*)::int as n from messages where conversation_id=$1 group by 1",
        [nova],
      );
      expect(Object.fromEntries(msgs.rows.map((r) => [r.channel_session_id, r.n]))).toEqual({ [s1]: 2, [s2]: 3 });

      const outra = await c.query(
        "select (select count(*)::int from conversations where organization_id=$1) as convs, (select count(*)::int from messages where conversation_id=$2) as msgs",
        [b, deB],
      );
      expect(outra.rows[0]).toEqual({ convs: 1, msgs: 4 });
    });
  });

  it("mensagem por outro número cai na mesma conversa e troca a conexão de envio; rede social fica à parte", async () => {
    await emTransacao(async (c) => {
      const a = await org(c, "rpc");
      const [s1, s2] = [await sessao(c, a), await sessao(c, a)];
      const social = await sessao(c, a, "zernio_social");
      const x = await contato(c, a);
      const up = async (s: string) =>
        (await c.query("select public.fn_upsert_wa_conversation($1,$2,$3) as id", [a, x, s])).rows[0].id as string;
      const sessaoDe = async (id: string) =>
        (await c.query("select channel_session_id from conversations where id=$1", [id])).rows[0].channel_session_id;

      const primeira = await up(s1);
      expect(await up(s2)).toBe(primeira);
      expect(await sessaoDe(primeira)).toBe(s2);

      const comeco = await c.query("select public.fn_service_begin($1,$2,$3) as b", [a, x, s1]);
      expect(comeco.rows[0].b.conversation_id).toBe(primeira);
      expect(await sessaoDe(primeira)).toBe(s1);

      const daRede = await up(social);
      expect(daRede).not.toBe(primeira);
      const n = await c.query("select count(*)::int as n from conversations where organization_id=$1 and contact_id=$2", [a, x]);
      expect(n.rows[0].n).toBe(2);
    });
  });
});
