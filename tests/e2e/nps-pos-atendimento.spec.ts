/**
 * NPS PÓS-ATENDIMENTO, PELA TELA — a jornada de quem opera (migration 0760).
 *
 * Quem liga o NPS é um GERENTE, em Análise › NPS. O cliente responde pelo
 * WhatsApp — aqui pelo MESMO webhook de produção (`/api/v1/webhooks/waha/<token>`),
 * não por INSERT direto: a captura da nota mora no banco (gatilho BEFORE INSERT),
 * e só a ingestão real prova que ela corre antes da reabertura.
 *
 * ⚠️ O que NÃO é o caminho de produção, e por quê: o WAHA aqui é um RECEIVER HTTP
 * de verdade nesta porta (`WAHA_API_BASE_URL` do `.env.e2e`), que registra o que o
 * app MANDOU para o WhatsApp. Não há celular do outro lado; o que se prova é o que
 * o app pediu ao WAHA para entregar. O relógio não é adiantado: o atraso de 1 min
 * da configuração é esperado de verdade. A única manipulação de estado é recuar o
 * `prazo_ate` de uma pesquisa para provar a expiração por prazo sem esperar horas.
 *
 * Quatro clientes, quatro destinos:
 *   A — "3"                      → nota baixa → pede motivo → motivo → agradece + aviso na Central
 *   B — "Quanto é o iphone 14?"  → NÃO é nota → pesquisa expira, conversa REABRE normalmente
 *   C — "10, porque vocês …"     → nota 10 + motivo na mesma frase → agradece, sem reabrir
 *   D — não responde             → prazo vence → mensagem de encerramento (1 vez)
 */
import { randomUUID } from "node:crypto";
import * as fs from "node:fs";
import * as http from "node:http";
import * as path from "node:path";

import { createClient } from "@supabase/supabase-js";

import { credenciaisSupabaseDeTeste } from "../../scripts/lib/env-de-teste";
import { lerCreds } from "./helpers/login-admin";
import { expect, test, type Page } from "./helpers/test";

const credenciais = credenciaisSupabaseDeTeste();
const db = createClient(credenciais.url, credenciais.serviceRole, {
  auth: { persistSession: false },
});

const SESSAO = "e2e-nps-session";
const TOKEN = "e2e-nps-token-0001";
const PORTA_WAHA = Number(new URL(process.env.WAHA_API_BASE_URL ?? "http://127.0.0.1:3999").port);
const SEGREDO = process.env.INTERNAL_SECRET ?? "";

const EVIDENCIA = path.join(process.cwd(), "evidence", "nps");
const foto = (nome: string) => {
  fs.mkdirSync(EVIDENCIA, { recursive: true });
  return path.join(EVIDENCIA, nome);
};

test.use({ viewport: { width: 1440, height: 1000 } });
test.describe.configure({ mode: "serial", timeout: 300_000 });

/* ─── o receiver de WhatsApp ─────────────────────────────────────────────── */
interface Pedido {
  url: string;
  body: Record<string, unknown> | null;
}
const recebido: Pedido[] = [];
let receiver: http.Server;

const enviosPara = (telefone: string) =>
  recebido
    .filter(
      (r) => r.url.startsWith("/api/sendText") && String(r.body?.chatId ?? "").startsWith(telefone),
    )
    .map((r) => String(r.body?.text ?? ""));

/* ─── os quatro clientes ─────────────────────────────────────────────────── */
const rodada = String(Math.floor(Math.random() * 1_000_000)).padStart(6, "0");
const fone = (n: number) => `5511977${rodada.slice(0, 4)}${n}0`;
interface Cliente {
  nome: string;
  telefone: string;
  conversa?: string;
  contato?: string;
}
const A: Cliente = { nome: "Cliente A (nota baixa)", telefone: fone(1) };
const B: Cliente = { nome: "Cliente B (pergunta)", telefone: fone(2) };
const C: Cliente = { nome: "Cliente C (nota + motivo)", telefone: fone(3) };
const D: Cliente = { nome: "Cliente D (não responde)", telefone: fone(4) };

let orgId = "";
let canalId = "";

async function chegou(c: Cliente, texto: string): Promise<string> {
  const id = `e2e-nps-${randomUUID()}`;
  const r = await fetch(
    `${process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3001"}/api/v1/webhooks/waha/${TOKEN}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        event: "message",
        session: SESSAO,
        payload: {
          id,
          from: `${c.telefone}@c.us`,
          fromMe: false,
          body: texto,
          timestamp: Math.floor(Date.now() / 1000),
          _data: { notifyName: c.nome },
        },
      }),
    },
  );
  expect(r.status, `o webhook precisa aceitar "${texto}"`).toBe(200);
  if (!c.conversa) {
    // A ingestão grava de forma assíncrona em alguns ramos: espera a mensagem existir.
    await expect
      .poll(
        async () =>
          (
            await db
              .from("messages")
              .select("conversation_id, contact_id")
              .eq("external_id", id)
              .maybeSingle()
          ).data,
        {
          timeout: 20_000,
        },
      )
      .not.toBeNull();
    const { data } = await db
      .from("messages")
      .select("conversation_id, contact_id")
      .eq("external_id", id)
      .single();
    c.conversa = data!.conversation_id as string;
    c.contato = data!.contact_id as string;
  }
  return id;
}

async function login(page: Page) {
  const creds = lerCreds();
  await page.context().clearCookies();
  await page.goto("/login");
  await page.locator("#email").fill(creds.users.manager!.email);
  await page.locator("#password").fill(creds.password);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page.waitForURL(/\/app/, { timeout: 30_000 });
}

const cron = (page: Page, rota: string) =>
  page.request.post(`/api/v1/cron/${rota}`, { headers: { authorization: `Bearer ${SEGREDO}` } });

const pesquisaDe = async (c: Cliente) =>
  (await db.from("nps_pesquisas").select("*").eq("conversation_id", c.conversa!).maybeSingle())
    .data as Record<string, unknown> | null;
const conversaDe = async (c: Cliente) =>
  (await db.from("conversations").select("status, service_revision").eq("id", c.conversa!).single())
    .data as {
    status: string;
    service_revision: number;
  };

/** A equipe responde pelo produto e fecha a conversa — o atendimento humano que o NPS mede. */
async function equipeResponde(page: Page, c: Cliente) {
  const r = await page.request.post("/api/v1/messages", {
    data: { conversation_id: c.conversa, type: "text", body: "Pronto, resolvi o seu caso." },
  });
  expect(r.status(), `responder ${c.nome}: ${await r.text()}`).toBeLessThan(300);
}
async function equipeFecha(page: Page, c: Cliente) {
  const r = await page.request.post(`/api/v1/conversations/${c.conversa}/close`, { data: {} });
  expect(r.status(), `fechar ${c.nome}: ${await r.text()}`).toBeLessThan(300);
}

/** A organização do e2e é compartilhada: o NPS dela começa e termina VAZIO. */
async function limparNps() {
  await db.from("nps_pesquisas").delete().eq("organization_id", orgId);
  await db
    .from("agent_inbox_items")
    .delete()
    .eq("organization_id", orgId)
    .eq("kind", "nps_detrator");
  await db.from("nps_configuracoes").delete().eq("organization_id", orgId);
  // As conversas e os contatos desta spec moram só no número dela: some tudo, e a
  // inbox da próxima rodada (e a evidência) não carrega o rastro desta.
  if (canalId) {
    const { data } = await db
      .from("conversations")
      .select("id, contact_id")
      .eq("organization_id", orgId)
      .eq("channel_session_id", canalId);
    const convs = (data ?? []) as { id: string; contact_id: string }[];
    if (convs.length > 0) {
      const ids = convs.map((c) => c.id);
      for (const r of [
        await db.from("messages").delete().in("conversation_id", ids),
        await db.from("conversations").delete().in("id", ids),
        await db
          .from("contacts")
          .delete()
          .in("id", [...new Set(convs.map((c) => c.contact_id))]),
      ]) {
        if (r.error) console.warn("[nps-e2e] limpeza:", r.error.message);
      }
    }
  }
}

test.beforeAll(async () => {
  receiver = http.createServer((req, res) => {
    let cru = "";
    req.on("data", (p) => (cru += p));
    req.on("end", () => {
      let body: Record<string, unknown> | null = null;
      try {
        body = cru ? (JSON.parse(cru) as Record<string, unknown>) : null;
      } catch {
        /* corpo que não é JSON */
      }
      recebido.push({ url: req.url ?? "", body });
      res.setHeader("content-type", "application/json");
      if ((req.url ?? "").startsWith("/api/sendText")) {
        res.end(
          JSON.stringify({
            id: {
              id: `3EB0${randomUUID().replace(/-/g, "").slice(0, 20).toUpperCase()}`,
              fromMe: true,
            },
          }),
        );
      } else if ((req.url ?? "").includes("check-exists")) {
        const fone = new URL(req.url!, "http://x").searchParams.get("phone") ?? "";
        res.end(JSON.stringify({ numberExists: true, chatId: `${fone}@c.us` }));
      } else {
        res.end("{}");
      }
    });
  });
  await new Promise<void>((ok) => receiver.listen(PORTA_WAHA, "127.0.0.1", ok));

  const creds = lerCreds() as unknown as { org_id: string };
  orgId = creds.org_id;

  const { data: ja } = await db
    .from("channel_sessions")
    .select("id")
    .eq("organization_id", orgId)
    .eq("waha_session_name", SESSAO)
    .maybeSingle();
  if (ja) {
    canalId = (ja as { id: string }).id;
    await db
      .from("channel_sessions")
      .update({ status: "WORKING", webhook_path_token: TOKEN } as never)
      .eq("id", canalId);
  } else {
    const { data, error } = await db
      .from("channel_sessions")
      .insert({
        organization_id: orgId,
        waha_session_name: SESSAO,
        display_name: "Número NPS (E2E)",
        phone_number: "+5511999990777",
        status: "WORKING",
        webhook_path_token: TOKEN,
        webhook_secret_encrypted: "\\x00",
      } as never)
      .select("id")
      .single();
    if (error) throw error;
    canalId = (data as { id: string }).id;
  }
  // A instalação nasce com o NPS DESLIGADO: sem linha de configuração.
  await limparNps();
});

test.afterAll(async () => {
  await limparNps();
  await new Promise<void>((ok) => receiver.close(() => ok()));
});

/* ─── 1. o gerente liga o NPS ────────────────────────────────────────────── */
test("1. o gerente abre Análise › NPS, vê o vazio e liga a pesquisa", async ({ page }) => {
  await login(page);
  await page.goto("/app/analise");
  await expect(page.getByRole("link", { name: /NPS/ }).first()).toBeVisible();
  await page.screenshot({ path: foto("01-hub-de-analise-com-a-porta.png") });

  await page.getByRole("link", { name: /NPS/ }).first().click();
  await page.waitForURL(/\/app\/analise\/nps/);
  await expect(page.getByRole("heading", { name: "Resultado" })).toBeVisible();
  await expect(page.getByText(/Nenhuma pesquisa foi enviada neste período/)).toBeVisible();
  await page.screenshot({ path: foto("02-nps-desligado.png"), fullPage: true });

  await page.locator("#nps-ligado").click();
  await page.getByLabel("Enviar depois de (minutos)").fill("1");
  await page.getByLabel("Vale por (horas)").fill("2");
  await page.locator("#nps-expira").click();
  await page.screenshot({ path: foto("03-nps-configurado.png"), fullPage: true });
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Configuração do NPS salva.")).toBeVisible();

  const { data: cfg } = await db
    .from("nps_configuracoes")
    .select("*")
    .eq("organization_id", orgId)
    .single();
  expect(cfg).toMatchObject({
    habilitada: true,
    atraso_minutos: 1,
    expira_em_horas: 2,
    avisar_ao_expirar: true,
  });
  await page.screenshot({ path: foto("04-nps-salvo.png"), fullPage: true });
});

/* ─── 2. quatro atendimentos, fechados pela equipe ───────────────────────── */
test("2. quatro clientes são atendidos por uma pessoa e as conversas são fechadas", async ({
  page,
}) => {
  await login(page);
  for (const c of [A, B, C, D]) {
    await chegou(c, "Olá, preciso de ajuda com o meu pedido");
    await equipeResponde(page, c);
  }

  // O cliente A é fechado PELA TELA, como o atendente faz.
  await page.goto(`/app/inbox?id=${A.conversa}`);
  await expect(page.getByText("Pronto, resolvi o seu caso.").first()).toBeVisible({
    timeout: 20_000,
  });
  await page.screenshot({ path: foto("05-inbox-antes-de-fechar.png") });
  await page.getByRole("button", { name: "Fechar", exact: true }).click();
  await page
    .getByRole("button", { name: /^Fechar$/ })
    .last()
    .click();
  await expect.poll(async () => (await conversaDe(A)).status, { timeout: 20_000 }).toBe("closed");
  // A tela precisa MOSTRAR o fechamento, e não só o banco ter gravado.
  await expect(page.getByText("Conversa fechada").first()).toBeVisible({ timeout: 20_000 });
  await page.screenshot({ path: foto("06-inbox-depois-de-fechar.png") });

  for (const c of [B, C, D]) await equipeFecha(page, c);
  for (const c of [A, B, C, D]) expect((await conversaDe(c)).status).toBe("closed");
  // Nenhuma pergunta sai antes do atraso configurado.
  expect((await cron(page, "nps-pesquisas")).status()).toBe(200);
  for (const c of [A, B, C, D])
    expect(enviosPara(c.telefone).filter((t) => /nota|0 a 10|recomend/i.test(t))).toEqual([]);
});

/* ─── 3. passado o atraso, o cron pergunta ───────────────────────────────── */
test("3. passado 1 minuto, o cliente recebe a pergunta — sem a conversa reabrir", async ({
  page,
}) => {
  await login(page);
  await page.waitForTimeout(65_000);
  const r = await cron(page, "nps-pesquisas");
  expect(r.status()).toBe(200);
  console.info("cron nps-pesquisas:", await r.text());

  for (const c of [A, B, C, D]) {
    const textos = enviosPara(c.telefone);
    expect(textos.length, `${c.nome}: a pergunta tem de ter saído`).toBeGreaterThanOrEqual(2); // 1 resposta da equipe + 1 pergunta
    expect((await pesquisaDe(c))?.estado, c.nome).toBe("aguardando_nota");
    expect((await conversaDe(c)).status, `${c.nome}: o envio não pode reabrir`).toBe("closed");
  }
  // A mesma pergunta não sai duas vezes se o cron roda de novo.
  const antes = recebido.length;
  await cron(page, "nps-pesquisas");
  expect(recebido.length).toBe(antes);
  console.info("pergunta enviada:", enviosPara(A.telefone).at(-1));
});

/* ─── 4. A: nota baixa → motivo → agradecimento + aviso ─────────────────── */
test("4. cliente A responde 3: a conversa NÃO reabre, o motivo é pedido, e a nota baixa chega à Central", async ({
  page,
}) => {
  await login(page);
  const vistas = recebido.length;
  const msgId = await chegou(A, "3");

  expect(await conversaDe(A), "a nota não pode reabrir a conversa").toMatchObject({
    status: "closed",
  });
  expect(await pesquisaDe(A)).toMatchObject({ estado: "aguardando_motivo", nota: 3 });
  const { count } = await db
    .from("event_log")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", orgId)
    .eq("event_type", "message.received")
    .like("payload->>message_id", `%${msgId}%`);
  expect(count ?? 0, "ninguém (IA, push, automação) pode ser acordado pela nota").toBe(0);

  await cron(page, "event-log-drain");
  await expect.poll(() => enviosPara(A.telefone).length, { timeout: 20_000 }).toBeGreaterThan(2);
  expect(enviosPara(A.telefone).at(-1)).toMatch(/o que|motivo|aconteceu/i);

  await chegou(A, "O atendimento demorou demais para responder");
  expect(await conversaDe(A), "o motivo também não reabre").toMatchObject({ status: "closed" });
  expect(await pesquisaDe(A)).toMatchObject({
    estado: "respondida",
    nota: 3,
    motivo: "O atendimento demorou demais para responder",
  });
  await cron(page, "event-log-drain");
  await expect
    .poll(async () => (await pesquisaDe(A))?.agradecimento_enviado_em, { timeout: 20_000 })
    .toBeTruthy();
  console.info(
    "agradecimento:",
    enviosPara(A.telefone).at(-1),
    "| enviados no total desde a nota:",
    recebido.length - vistas,
  );

  await page.goto("/app/ai/inbox");
  await expect(page.getByText("Um cliente deu uma nota baixa ao atendimento").first()).toBeVisible({
    timeout: 20_000,
  });
  await page.screenshot({ path: foto("07-central-aviso-de-nota-baixa.png"), fullPage: true });
});

/* ─── 5. B: uma pergunta no lugar da nota ───────────────────────────────── */
test("5. cliente B pergunta 'Quanto é o iphone 14?': não é nota, a pesquisa expira e a conversa reabre", async ({
  page,
}) => {
  await login(page);
  const rev = (await conversaDe(B)).service_revision;
  await chegou(B, "Quanto é o iphone 14?");
  expect(await conversaDe(B), "a pergunta de verdade reabre a conversa").toMatchObject({
    status: "open",
  });
  expect((await conversaDe(B)).service_revision).toBeGreaterThan(rev);
  expect(await pesquisaDe(B)).toMatchObject({
    estado: "expirada",
    expirada_por: "outra_mensagem",
    nota: null,
  });

  // Nenhuma mensagem de encerramento: a conversa já voltou ao atendimento.
  await cron(page, "nps-pesquisas");
  expect(enviosPara(B.telefone).some((t) => /encerr|obrigad/i.test(t))).toBe(false);

  await page.goto(`/app/inbox?id=${B.conversa}`);
  // O histórico inteiro carregou (a primeira fala só existe no painel, não na lista).
  await expect(page.getByText("Olá, preciso de ajuda com o meu pedido")).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByText("Quanto é o iphone 14?").first()).toBeVisible();
  await page.screenshot({ path: foto("08-inbox-pergunta-reabriu-a-conversa.png") });
});

/* ─── 6. C: nota e motivo na mesma frase ────────────────────────────────── */
test("6. cliente C responde '10, porque vocês são muito simpáticos': nota 10 e motivo, sem reabrir", async ({
  page,
}) => {
  await login(page);
  await chegou(C, "10, porque vocês são muito simpáticos");
  expect(await conversaDe(C)).toMatchObject({ status: "closed" });
  expect(await pesquisaDe(C)).toMatchObject({ estado: "respondida", nota: 10 });
  expect(String((await pesquisaDe(C))?.motivo)).toContain("vocês são muito simpáticos");
  await cron(page, "event-log-drain");
  await expect
    .poll(async () => (await pesquisaDe(C))?.agradecimento_enviado_em, { timeout: 20_000 })
    .toBeTruthy();
  // Nota 10 não é detrator: nenhum aviso para a equipe.
  const { count } = await db
    .from("agent_inbox_items")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", orgId)
    .eq("kind", "nps_detrator")
    .eq("ref_id", C.conversa!);
  expect(count ?? 0).toBe(0);
});

/* ─── 7. D: o prazo vence ───────────────────────────────────────────────── */
test("7. cliente D não responde: o prazo vence e sai UMA mensagem de encerramento", async ({
  page,
}) => {
  await login(page);
  expect(await pesquisaDe(D)).toMatchObject({ estado: "aguardando_nota" });
  // Recuar o prazo é a única manipulação do relógio: esperar 2 h não cabe num teste.
  await db
    .from("nps_pesquisas")
    .update({ prazo_ate: new Date(Date.now() - 60_000).toISOString() } as never)
    .eq("id", (await pesquisaDe(D))!.id as string);
  const antes = enviosPara(D.telefone).length;
  await cron(page, "nps-pesquisas");
  expect(await pesquisaDe(D)).toMatchObject({ estado: "expirada", expirada_por: "prazo" });
  await expect.poll(() => enviosPara(D.telefone).length, { timeout: 20_000 }).toBe(antes + 1);
  expect(await conversaDe(D)).toMatchObject({ status: "closed" });
  console.info("encerramento:", enviosPara(D.telefone).at(-1));
  await cron(page, "nps-pesquisas");
  expect(enviosPara(D.telefone).length, "a mensagem de encerramento sai uma vez só").toBe(
    antes + 1,
  );
  // Uma nota tardia ("8") depois do prazo é mensagem comum: reabre normalmente.
  await chegou(D, "8");
  expect(await conversaDe(D)).toMatchObject({ status: "open" });
});

/* ─── 8. o resultado em Análise ─────────────────────────────────────────── */
test("8. Análise › NPS mostra o resultado: nota média, detrator, promotor e os motivos", async ({
  page,
}) => {
  await login(page);
  await page.goto("/app/analise/nps");
  await expect(page.getByRole("heading", { name: "Resultado" })).toBeVisible();
  await expect(page.getByText("O atendimento demorou demais para responder")).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByText(/vocês são muito simpáticos/)).toBeVisible();
  await page.screenshot({ path: foto("09-nps-resultado.png"), fullPage: true });

  const r = await page.request.get("/api/v1/nps/resumo?dias=30");
  expect(r.status()).toBe(200);
  console.info("resumo:", JSON.stringify((await r.json()).data).slice(0, 600));
});
