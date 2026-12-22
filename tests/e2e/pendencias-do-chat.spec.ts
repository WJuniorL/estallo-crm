/**
 * Pendências do chat — provadas pela tela, como a pessoa usaria:
 *  1. o aviso de número desconectado some sozinho quando o número reconecta
 *     (a reconexão pela tela avisa o layout pelo evento `estallo:conexoes-mudaram`);
 *  2. gerente filtra a Inbox por responsável (agent não vê o campo);
 *  3. mensagem que falhou ganha "Tentar novamente" — uma vez só, sem duplicar;
 *  4. a barra de rolagem fina sob as categorias aparece quando a faixa rola;
 *  5. tarefa atrasada acende o sinal no ícone de Tarefas.
 *
 * Seeds à mão no banco local, pela service role, apagados no fim. Nada aqui fala
 * com o WAHA: o canal do reenvio fica fora de `WORKING`, então a mensagem nova só
 * entra na fila — nenhuma mensagem sai para número nenhum.
 */
import { randomInt, randomUUID } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";

import { createClient } from "@supabase/supabase-js";

import { credenciaisSupabaseDeTeste } from "../../scripts/lib/env-de-teste";
import { expect, test, type Page } from "./helpers/test";

interface E2ECreds {
  password: string;
  org_id: string;
  users: Record<string, { id: string; email: string; role: string }>;
}

const creds = JSON.parse(fs.readFileSync(path.join(process.cwd(), ".e2e-creds.json"), "utf8")) as E2ECreds;
const EVIDENCE = path.join(process.cwd(), "evidence/pendencias-chat");
const ORG = creds.org_id;
const SUFIXO = randomUUID().slice(0, 8);

const { url, serviceRole } = credenciaisSupabaseDeTeste();
const db = createClient(url, serviceRole, { auth: { persistSession: false } });

async function insere(tabela: string, valores: Record<string, unknown>): Promise<string> {
  const { data, error } = await db.from(tabela).insert(valores).select("id").single();
  if (error) throw new Error(`${tabela}: ${error.message}`);
  return (data as { id: string }).id;
}

async function login(page: Page, email: string): Promise<void> {
  await page.goto("/login");
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(creds.password);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page.waitForURL(/\/app\//);
}

const NOME_ANA = `Cliente da Ana ${SUFIXO}`;
const NOME_CAIO = `Cliente do Caio ${SUFIXO}`;
const NOME_FALHA = `Cliente da falha ${SUFIXO}`;
let canalCaido = "";
let canalDoReenvio = "";
let conversaDaFalha = "";
let mensagemQueFalhou = "";
let tarefa = "";

async function conversa(canal: string, nome: string, dono: string | null): Promise<string> {
  const contato = await insere("contacts", {
    organization_id: ORG,
    name: nome,
    phone_number: `+5511${randomInt(100000000, 1000000000)}`,
  });
  return insere("conversations", {
    organization_id: ORG,
    contact_id: contato,
    channel_session_id: canal,
    status: "open",
    assigned_to_user_id: dono,
    last_message_at: new Date().toISOString(),
  });
}

test.beforeAll(async () => {
  // Parada, com nome que NÃO é de seed: a faixa só anuncia conexão de verdade.
  canalCaido = await insere("channel_sessions", {
    organization_id: ORG,
    waha_session_name: `pc-caido-${SUFIXO}`,
    display_name: `Número de teste ${SUFIXO}`,
    status: "STOPPED",
    webhook_secret_encrypted: "\\x00",
  });
  // Fora de WORKING e fora do que avisa: o reenvio só entra na fila.
  canalDoReenvio = await insere("channel_sessions", {
    organization_id: ORG,
    waha_session_name: `pc-reenvio-${SUFIXO}`,
    display_name: `Canal do reenvio ${SUFIXO}`,
    status: "STARTING",
    webhook_secret_encrypted: "\\x00",
  });
  await conversa(canalDoReenvio, NOME_ANA, creds.users.agent!.id);
  await conversa(canalDoReenvio, NOME_CAIO, creds.users.manager!.id);
  conversaDaFalha = await conversa(canalDoReenvio, NOME_FALHA, creds.users.manager!.id);
  const contato = (await db.from("conversations").select("contact_id").eq("id", conversaDaFalha).single())
    .data!.contact_id as string;
  mensagemQueFalhou = await insere("messages", {
    organization_id: ORG,
    conversation_id: conversaDaFalha,
    channel_session_id: canalDoReenvio,
    contact_id: contato,
    type: "text",
    direction: "outbound",
    status: "failed",
    body: `Mensagem que falhou ${SUFIXO}`,
    sent_via: "user",
    sent_by_user_id: creds.users.manager!.id,
    sent_at: new Date().toISOString(),
    error_code: "send_failed",
    error_message: "Falha de teste",
  });
  tarefa = await insere("crm_tasks", {
    organization_id: ORG,
    title: `Tarefa atrasada ${SUFIXO}`,
    due_date: new Date(Date.now() - 2 * 86_400_000).toISOString(),
    status: "pending",
    assigned_to: creds.users.manager!.id,
    created_by: creds.users.manager!.id,
  });
});

test.afterAll(async () => {
  await db.from("crm_tasks").delete().eq("id", tarefa);
  for (const canal of [canalCaido, canalDoReenvio]) {
    // As conversas do canal vão junto: apaga as mensagens e as conversas antes.
    const { data: conversas } = await db.from("conversations").select("id, contact_id").eq("channel_session_id", canal);
    for (const c of conversas ?? []) {
      await db.from("messages").delete().eq("conversation_id", c.id);
      await db.from("conversations").delete().eq("id", c.id);
      await db.from("contacts").delete().eq("id", c.contact_id);
    }
    await db.from("channel_sessions").delete().eq("id", canal);
  }
});

test("1. o aviso de número desconectado some sozinho quando o número reconecta", async ({ page }) => {
  test.setTimeout(90_000);
  await login(page, creds.users.manager!.email);
  await page.goto("/app/inbox");
  const faixa = page.getByRole("alert").filter({ hasText: `Número de teste ${SUFIXO}` });
  await expect(faixa).toBeVisible({ timeout: 20_000 });
  await page.screenshot({ path: path.join(EVIDENCE, "1-aviso-desconectado.png") });

  // Reconecta pelo lado de quem manda (webhook de status do WAHA grava isto).
  await db.from("channel_sessions").update({ status: "WORKING" }).eq("id", canalCaido);
  // Sem polling: sem o aviso de reconexão, o layout não relê (é o que a tela de
  // Conexões faz ao terminar de conectar — `handleConnected`). Sem WAHA real, o
  // evento é disparado à mão, exatamente como ela o faz.
  await page.waitForTimeout(1_500);
  await expect(faixa).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("estallo:conexoes-mudaram")));
  // Sem recarregar a página e sem fechar o aviso: ele tem de sair sozinho.
  await expect(faixa).toBeHidden({ timeout: 20_000 });
  await page.screenshot({ path: path.join(EVIDENCE, "1-aviso-sumiu-sozinho.png") });
});

test("2. gerente filtra por responsável; agent não vê o campo", async ({ page, browser }) => {
  await login(page, creds.users.manager!.email);
  await page.goto("/app/inbox");
  await expect(page.getByText(NOME_ANA)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(NOME_CAIO)).toBeVisible();

  await page.getByRole("button", { name: "Filtrar conversas" }).click();
  await page.getByLabel("Filtrar por responsável").click();
  await page.screenshot({ path: path.join(EVIDENCE, "2-filtro-responsavel-aberto.png") });
  await page.getByRole("option").filter({ hasText: /agent/i }).first().click();
  await page.getByRole("button", { name: "Aplicar filtros" }).click();

  await expect(page.getByText(NOME_ANA)).toBeVisible();
  await expect(page.getByText(NOME_CAIO)).toHaveCount(0);
  await page.screenshot({ path: path.join(EVIDENCE, "2-filtrado-pela-ana.png") });

  // Papel sem corte: a rota recusa o id de outro membro.
  const proibido = await (async () => {
    const ctx = await browser.newContext();
    const p = await ctx.newPage();
    await login(p, creds.users.agent!.email);
    await p.goto("/app/inbox");
    await p.getByRole("button", { name: "Filtrar conversas" }).click();
    const campo = await p.getByLabel("Filtrar por responsável").count();
    const status = (await p.request.get(`/api/v1/conversations?assigned_to=${creds.users.manager!.id}`)).status();
    await ctx.close();
    return { campo, status };
  })();
  expect(proibido).toEqual({ campo: 0, status: 403 });
});

test("3. Tentar novamente reenvia a falha uma vez só", async ({ page }) => {
  await login(page, creds.users.manager!.email);
  await page.goto(`/app/inbox?id=${conversaDaFalha}`);
  const botao = page.getByRole("button", { name: /Tentar novamente/ });
  await expect(botao).toBeVisible({ timeout: 20_000 });
  await page.screenshot({ path: path.join(EVIDENCE, "3-falha-com-botao.png") });
  await botao.click();

  await expect(page.getByText("Reenviada")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("button", { name: /Tentar novamente/ })).toHaveCount(0);
  await page.screenshot({ path: path.join(EVIDENCE, "3-reenviada.png") });

  const { data: linhas } = await db
    .from("messages")
    .select("id, status, metadata")
    .eq("conversation_id", conversaDaFalha)
    .eq("direction", "outbound");
  expect(linhas).toHaveLength(2);
  expect(linhas!.filter((l) => (l.metadata as { retry_of?: string }).retry_of === mensagemQueFalhou)).toHaveLength(1);

  // Pela rota, de novo e com OUTRA chave: o servidor recusa — não há segundo envio.
  const segunda = await page.request.post("/api/v1/messages", {
    headers: { "Idempotency-Key": randomUUID() },
    data: {
      conversation_id: conversaDaFalha,
      type: "text",
      body: `Mensagem que falhou ${SUFIXO}`,
      retry_of_message_id: mensagemQueFalhou,
    },
  });
  expect(segunda.status()).toBe(409);
  const { count } = await db
    .from("messages")
    .select("id", { count: "exact", head: true })
    .eq("conversation_id", conversaDaFalha)
    .eq("direction", "outbound");
  expect(count).toBe(2);
});

test("4. barra de rolagem fina sob as categorias, só quando a faixa rola", async ({ page }) => {
  await login(page, creds.users.manager!.email);
  await page.goto("/app/inbox");
  const abas = page.getByRole("tablist", { name: "Categorias de conversas" });
  await expect(abas).toBeVisible({ timeout: 20_000 });

  // Faixa que cabe: sem barra. Espremida: aparece, fina e abaixo das abas.
  await page.evaluate(() => document.querySelector<HTMLElement>(".ibx-categories-wrap")!.style.setProperty("width", "100%"));
  const barra = page.getByTestId("rolagem-das-categorias");
  const cabe = await abas.evaluate((el) => el.scrollWidth <= el.clientWidth);
  if (cabe) await expect(barra).toHaveCount(0);

  await page.evaluate(() => {
    const w = document.querySelector<HTMLElement>(".ibx-categories-wrap")!;
    w.style.setProperty("width", "220px");
    w.style.setProperty("max-width", "220px");
  });
  await expect(barra).toBeVisible();
  const m = await page.evaluate(() => {
    const lista = document.querySelector<HTMLElement>(".ibx-categories")!.getBoundingClientRect();
    const b = document.querySelector<HTMLElement>('[data-testid="rolagem-das-categorias"]')!;
    const r = b.getBoundingClientRect();
    const t = b.firstElementChild as HTMLElement;
    return {
      altura: r.height,
      abaixoDasAbas: r.top >= lista.bottom - 4,
      raio: getComputedStyle(t).borderTopLeftRadius,
      cor: getComputedStyle(t).backgroundColor,
      trilha: getComputedStyle(b).backgroundColor,
      indicadorLargura: t.getBoundingClientRect().width,
      trilhaLargura: r.width,
    };
  });
  expect(m.altura).toBeLessThanOrEqual(4);
  expect(m.abaixoDasAbas).toBe(true);
  expect(m.indicadorLargura).toBeLessThan(m.trilhaLargura);
  await page.screenshot({ path: path.join(EVIDENCE, "4-barra-de-rolagem.png"), clip: { x: 0, y: 0, width: 520, height: 260 } });

  // Rola até o fim: o indicador acompanha.
  const antes = await barra.locator("span").evaluate((el) => el.getBoundingClientRect().left);
  await abas.evaluate((el) => (el.scrollLeft = el.scrollWidth));
  await expect.poll(() => barra.locator("span").evaluate((el) => el.getBoundingClientRect().left)).toBeGreaterThan(antes);
  await page.screenshot({ path: path.join(EVIDENCE, "4-barra-de-rolagem-no-fim.png"), clip: { x: 0, y: 0, width: 520, height: 260 } });
});

test("5. tarefa atrasada acende o sinal no ícone de Tarefas", async ({ page }) => {
  await login(page, creds.users.manager!.email);
  await page.goto("/app/inbox");
  const sinal = page.getByRole("link", { name: /Tarefas/ }).first().getByTestId("contador-de-tarefas");
  await expect(sinal).toBeVisible({ timeout: 20_000 });
  await expect(sinal).toHaveAttribute("aria-label", /tarefa(s)? atrasada/);
  await page.screenshot({ path: path.join(EVIDENCE, "5-sinal-de-tarefa-atrasada.png") });

  // Concluída, o sinal some na próxima leitura.
  await db.from("crm_tasks").update({ status: "done" }).eq("id", tarefa);
  await page.reload();
  await expect(page.getByTestId("contador-de-tarefas")).toHaveCount(0, { timeout: 20_000 });
  await db.from("crm_tasks").update({ status: "pending" }).eq("id", tarefa);
});
