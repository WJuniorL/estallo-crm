/**
 * A API pública de ponta a ponta, pela tela e por HTTP de verdade:
 *
 *  - da tela de API Tokens se chega à documentação, que abre sem sessão;
 *  - o modal explica, avisa a combinação que não funcionaria, e a chave recém-criada
 *    não se perde com Esc nem clique fora;
 *  - a chave usa só o que foi marcado, só nesta empresa, e para na hora em que é revogada;
 *  - chave ausente, inventada ou vencida não entra;
 *  - o que a documentação mostra em cada rota é o que a rota devolve.
 *
 * Pré-requisito: `.e2e-creds.json` (scripts/seed-e2e-credentials.ts).
 */
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import * as path from "node:path";

import type { APIRequestContext, APIResponse } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { ENDPOINTS } from "../../lib/api/catalogo-da-api";
import { credenciaisSupabaseDeTeste } from "../../scripts/lib/env-de-teste";
import { lerCreds, loginComoAdmin } from "./helpers/login-admin";
import { expect, test } from "./helpers/test";

const EVIDENCIA = path.join(process.cwd(), "evidence", "api-tokens-e-documentacao");
mkdirSync(EVIDENCIA, { recursive: true });

const { url, serviceRole } = credenciaisSupabaseDeTeste();
const db = createClient(url, serviceRole, { auth: { persistSession: false } });
const creds = lerCreds() as ReturnType<typeof lerCreds> & { org_id: string };
const MARCA = Date.now().toString(36);

interface Empresa {
  org: string;
  contato: string;
  lead: string;
  conversa: string;
  agente: string;
  versao: string;
}
let nossa: Empresa;
let outra: Empresa;
let autor = "";

test.describe.configure({ mode: "serial", timeout: 120_000 });

async function inserir(tabela: string, linha: Record<string, unknown>): Promise<string> {
  const { data, error } = await db.from(tabela).insert(linha).select("id").single();
  if (error) throw new Error(`${tabela}: ${error.message}`);
  return data.id as string;
}

async function povoar(org: string): Promise<Empresa> {
  const contato = await inserir("contacts", {
    organization_id: org,
    display_name: `Cliente ${MARCA} ${org.slice(0, 4)}`,
    phone_number: `+55119${Math.floor(1e7 + Math.random() * 8.9e7)}`,
  });
  const etapa = await db
    .from("crm_stages")
    .select("id, pipeline_id")
    .eq("organization_id", org)
    .order("position")
    .limit(1)
    .single();
  if (etapa.error) throw etapa.error;
  const lead = await inserir("crm_leads", {
    organization_id: org,
    pipeline_id: etapa.data.pipeline_id,
    stage_id: etapa.data.id,
    title: `Negócio ${MARCA}`,
    contact_id: contato,
  });
  const canal = await inserir("channel_sessions", {
    organization_id: org,
    waha_session_name: `api-${randomUUID()}`,
    display_name: `Canal ${MARCA}`,
    status: "STOPPED",
    webhook_secret_encrypted: "\\x00",
  });
  const conversa = await inserir("conversations", {
    organization_id: org,
    contact_id: contato,
    channel_session_id: canal,
  });
  const agente = await inserir("ai_agents", {
    organization_id: org,
    name: `Agente ${MARCA}`,
    system_prompt: "Atenda com clareza e cordialidade.",
    kind: "mcp_agent",
  });
  const versao = await inserir("ai_agent_versions", {
    organization_id: org,
    agent_id: agente,
    version_number: 1,
    system_prompt: "Atenda com clareza e cordialidade.",
    provider: "openai",
    model: "gpt-6-luna",
  });
  return { org, contato, lead, conversa, agente, versao };
}

/** Chave gravada direto no banco: para os casos que a tela não cria (vencida, revogada, todas as permissões). */
async function chaveNoBanco(
  scopes: string[],
  extra: Record<string, unknown> = {},
): Promise<string> {
  const prefix = `dsk_${randomBytes(4).toString("hex")}`;
  const chave = `${prefix}_${randomBytes(32).toString("base64url")}`;
  await inserir("api_tokens", {
    organization_id: creds.org_id,
    created_by: autor,
    name: `e2e ${MARCA}`,
    prefix,
    token_hash: `\\x${createHash("sha256").update(chave).digest("hex")}`,
    scopes,
    ...extra,
  });
  return chave;
}

const com = (chave: string) => ({ Authorization: `Bearer ${chave}` });
const erro = async (res: APIResponse) => (await res.json()).error.code as string;

test.beforeAll(async () => {
  const dono = await db
    .from("user_organizations")
    .select("user_id")
    .eq("organization_id", creds.org_id)
    .eq("role", "admin")
    .limit(1)
    .single();
  if (dono.error) throw dono.error;
  autor = dono.data.user_id;
  const org = await inserir("organizations", {
    slug: `api-outra-${MARCA}`,
    legal_name: "Outra Empresa",
    display_name: "Outra Empresa",
  });
  nossa = await povoar(creds.org_id);
  outra = await povoar(org);
});

let chaveDaTela = "";

test("da tela de tokens se chega à documentação, e o modal cria uma chave que não se perde", async ({
  page,
}) => {
  await loginComoAdmin(page, creds);
  await page.goto("/app/settings/api-tokens");
  const link = page.getByRole("link", { name: /Ver a documentação da API/ });
  await expect(link).toHaveAttribute("href", "/developer/documentation");
  const [aba] = await Promise.all([page.waitForEvent("popup"), link.click()]);
  await expect(aba.getByRole("heading", { level: 1, name: "Documentação da API" })).toBeVisible();
  await aba.close();

  await page.getByRole("button", { name: "Criar token" }).click();
  const modal = page.getByRole("dialog", { name: "Criar novo token" });
  await modal.getByRole("textbox", { name: "Nome" }).fill(`Site ${MARCA}`);
  await modal.getByRole("button", { name: "Criar token" }).click();
  await expect(modal.getByRole("alert")).toHaveText("Marque ao menos uma permissão.");
  await modal.getByRole("checkbox", { name: "Enviar em nome de um atendente" }).check();
  await expect(modal.getByRole("alert")).toContainText("marque também");
  await modal.getByRole("checkbox", { name: "Enviar em nome de um atendente" }).uncheck();
  await modal.getByRole("checkbox", { name: "Ler contatos" }).check();
  await modal.getByRole("checkbox", { name: "Editar leads" }).check();
  await expect(modal.getByRole("alert")).toBeHidden();
  await modal.getByLabel("Validade").click();
  await page.getByRole("option", { name: "30 dias" }).click();
  await page.screenshot({ path: path.join(EVIDENCIA, "modal-criar.png") });
  await modal.getByRole("button", { name: "Criar token" }).click();

  const criado = page.getByRole("dialog", { name: "Token criado" });
  chaveDaTela = (await criado.getByTestId("chave-criada").textContent()) ?? "";
  expect(chaveDaTela).toMatch(/^dsk_[0-9a-f]{8}_[\w-]{43}$/);
  await page.keyboard.press("Escape");
  await page.mouse.click(5, 5);
  await expect(criado).toBeVisible();
  await page.screenshot({
    path: path.join(EVIDENCIA, "token-criado.png"),
    mask: [criado.getByTestId("chave-criada")],
    maskColor: "#c9c9d6",
  });
  await criado.getByRole("button", { name: "Já guardei, fechar" }).click();
  await expect(criado).toBeHidden();
  await expect(page.getByText(`Site ${MARCA}`)).toBeVisible();
  await page.screenshot({ path: path.join(EVIDENCIA, "tokens.png"), fullPage: true });
  expect(await page.content(), "a chave não fica na página depois de fechar").not.toContain(
    chaveDaTela,
  );

  const { data } = await db
    .from("api_tokens")
    .select("token_hash, expires_at")
    .eq("name", `Site ${MARCA}`)
    .single();
  expect(data!.token_hash).toBe(`\\x${createHash("sha256").update(chaveDaTela).digest("hex")}`);
  const dias = (Date.parse(data!.expires_at) - Date.now()) / 86_400_000;
  expect(dias).toBeGreaterThan(29.9);
  expect(dias).toBeLessThanOrEqual(30);
});

test("a chave faz só o que foi marcado, só nesta empresa", async ({ request }) => {
  const headers = com(chaveDaTela);
  const lista = await request.get(`/api/v1/contacts?search=${MARCA}`, { headers });
  expect(lista.status()).toBe(200);
  const { data } = await lista.json();
  expect(data.map((c: { id: string }) => c.id)).toEqual([nossa.contato]);
  expect(JSON.stringify(data)).not.toContain("cpf_hash");

  const corpo = { value_cents: 250000, tags: ["e2e"] };
  expect(
    (await request.patch(`/api/v1/leads/${nossa.lead}`, { headers, data: corpo })).status(),
  ).toBe(200);
  expect(
    (await request.patch(`/api/v1/leads/${outra.lead}`, { headers, data: corpo })).status(),
  ).toBe(404);
  // Vincular o próprio lead ao contato de outra empresa também não.
  const vinculo = await request.patch(`/api/v1/leads/${nossa.lead}`, {
    headers,
    data: { contact_id: outra.contato },
  });
  expect(vinculo.status()).toBeGreaterThanOrEqual(400);
  const intacto = await db
    .from("crm_leads")
    .select("value_cents, tags")
    .eq("id", outra.lead)
    .single();
  expect(intacto.data).toMatchObject({ value_cents: null });
  const nosso = await db
    .from("crm_leads")
    .select("contact_id, value_cents")
    .eq("id", nossa.lead)
    .single();
  expect(nosso.data).toEqual({ contact_id: nossa.contato, value_cents: 250000 });

  // Não marcado: envio. E a organização no corpo ou na consulta é ignorada.
  const envio = await request.post("/api/v1/messages", {
    headers,
    data: { conversation_id: nossa.conversa, body: "oi" },
  });
  expect(envio.status()).toBe(403);
  expect(await erro(envio)).toBe("forbidden_role");
  const desvio = await request.get(
    `/api/v1/contacts?search=${MARCA}&organization_id=${outra.org}`,
    { headers },
  );
  expect((await desvio.json()).data?.map((c: { id: string }) => c.id) ?? []).not.toContain(
    outra.contato,
  );
});

test("outra empresa é invisível em toda rota que recebe um identificador", async ({ request }) => {
  const headers = com(
    await chaveNoBanco(["mcp:read", "mcp:write", "config:read", "config:write", "role:admin"]),
  );
  const troca = (caminho: string) =>
    caminho
      .replace("{version_id}", outra.versao)
      .replace(
        "{id}",
        caminho.includes("/leads/")
          ? outra.lead
          : caminho.includes("/agents/")
            ? outra.agente
            : outra.conversa,
      );
  for (const e of ENDPOINTS.filter((x) => x.caminho.includes("{id}"))) {
    const res = await request.fetch(troca(e.caminho), {
      method: e.metodo,
      headers,
      ...(e.arquivo
        ? {
            multipart: {
              file: { name: "a.txt", mimeType: "text/plain", buffer: Buffer.from("oi") },
            },
          }
        : e.corpo
          ? { data: e.id === "publicar-versao" ? { version_id: outra.versao } : e.corpo }
          : {}),
    });
    if (e.id === "listar-versoes") {
      expect((await res.json()).data, e.id).toEqual([]);
      continue;
    }
    expect(res.status(), `${e.metodo} ${e.caminho}: ${await res.text()}`).toBe(404);
  }
  const mensagem = await request.post("/api/v1/messages", {
    headers,
    data: { conversation_id: outra.conversa, body: "oi" },
  });
  expect(mensagem.status()).toBe(404);
  const abrir = await request.post("/api/v1/conversations/open-with-contact", {
    headers,
    data: { contact_id: outra.contato },
  });
  expect(abrir.status()).toBe(404);
  const restou = await db
    .from("ai_agents")
    .select("archived_at, paused_at")
    .eq("id", outra.agente)
    .single();
  expect(restou.data).toEqual({ archived_at: null, paused_at: null });
});

test("sem chave, com chave inventada, vencida ou revogada: 401", async ({ request, page }) => {
  const contatos = (headers?: Record<string, string>) =>
    request.get("/api/v1/contacts", { headers });
  expect((await contatos()).status()).toBe(401);
  expect(
    (await contatos(com(`dsk_00000000_${randomBytes(32).toString("base64url")}`))).status(),
  ).toBe(401);
  const vencida = await chaveNoBanco(["contacts:read"], {
    expires_at: new Date(Date.now() - 1000).toISOString(),
  });
  const recusada = await contatos(com(vencida));
  expect(recusada.status()).toBe(401);
  expect(await erro(recusada)).toBe("unauthenticated");
  expect(
    (await request.get(`/api/v1/contacts?api_key=${chaveDaTela}`)).status(),
    "chave na URL não vale",
  ).toBe(401);

  expect((await contatos(com(chaveDaTela))).status()).toBe(200);
  await loginComoAdmin(page, creds);
  await page.goto("/app/settings/api-tokens");
  await page.getByRole("button", { name: `Revogar: Site ${MARCA}` }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Revogar" }).click();
  await expect(page.getByText("Token revogado.")).toBeVisible();
  expect((await contatos(com(chaveDaTela))).status()).toBe(401);
});

test("a chave não entra nas rotas que são só da tela", async ({ request }) => {
  const headers = com(
    await chaveNoBanco(["mcp:read", "mcp:write", "config:read", "config:write", "role:admin"]),
  );
  for (const caminho of [
    "settings/api-tokens",
    `contacts/${nossa.contato}`,
    "leads",
    "conversations",
    "team/members",
  ]) {
    expect((await request.get(`/api/v1/${caminho}`, { headers })).status(), caminho).toBe(401);
  }
  const forjar = await request.post("/api/v1/settings/api-tokens", {
    headers,
    data: { name: "x1", scopes: ["mcp:read"] },
  });
  expect(forjar.status(), "chave não cria outra chave").toBe(401);
});

test("na sessão do administrador: o vínculo com registro de outra empresa é recusado", async ({
  page,
}) => {
  await loginComoAdmin(page, creds);
  const tarefa = { title: `Tarefa ${MARCA}`, due_date: "2030-01-01T12:00:00Z" };
  const funil = async (lead: string) =>
    (await db.from("crm_leads").select("pipeline_id, stage_id").eq("id", lead).single()).data!;
  const daqui = await funil(nossa.lead);
  const fonte = await inserir("webhook_sources", {
    organization_id: creds.org_id,
    name: `Fonte ${MARCA}`,
    path_token: randomUUID(),
    default_pipeline_id: daqui.pipeline_id,
    default_stage_id: daqui.stage_id,
  });
  const alheio = await funil(outra.lead);
  const tentativas = [
    page.request.post("/api/v1/tasks", { data: { ...tarefa, lead_id: outra.lead } }),
    page.request.post("/api/v1/tasks", { data: { ...tarefa, contact_id: outra.contato } }),
    page.request.patch(`/api/v1/webhook-sources/${fonte}`, {
      data: { default_pipeline_id: alheio.pipeline_id },
    }),
  ];
  for (const res of await Promise.all(tentativas)) expect(res.status(), await res.text()).toBe(422);
  const certa = await page.request.post("/api/v1/tasks", {
    data: { ...tarefa, lead_id: nossa.lead },
  });
  expect(certa.status(), await certa.text()).toBe(201);
  // A batida que roda as tarefas de todas as empresas não é do administrador de uma.
  expect((await page.request.post("/api/v1/system/relogio/tick")).status()).toBe(403);
  await db.from("webhook_sources").delete().eq("id", fonte);
});

test("nenhuma rota da API responde com sucesso a quem chega sem credencial", async ({
  request,
}) => {
  test.setTimeout(300_000);
  // Pública de propósito: a sonda de saúde, que responde 503 quando falta o Redis ou o WhatsApp.
  // Qualquer outra resposta 2xx seria uma porta aberta.
  const publicas = new Set(["GET /api/v1/health"]);
  const raiz = path.join(process.cwd(), "app", "api");
  const abertas: string[] = [];
  let medidas = 0;
  for (const arquivo of readdirSync(raiz, { recursive: true, encoding: "utf8" })) {
    if (path.basename(arquivo) !== "route.ts") continue;
    const caminho = `/api/${path.dirname(arquivo).replaceAll("\\", "/")}`.replace(
      /\[[^\]]+\]/g,
      randomUUID(),
    );
    const fonte = readFileSync(path.join(raiz, arquivo), "utf8");
    for (const [, metodo] of fonte.matchAll(
      /export (?:async function|const) (GET|POST|PUT|PATCH|DELETE)\b/g,
    )) {
      const res = await request.fetch(caminho, {
        method: metodo,
        maxRedirects: 0,
        ...(metodo === "GET" || metodo === "DELETE" ? {} : { data: {} }),
      });
      medidas++;
      if (publicas.has(`${metodo} ${caminho}`)) continue;
      if (res.status() >= 500) abertas.push(`${metodo} ${caminho} → ${res.status()} (quebrou)`);
      if (res.ok()) abertas.push(`${metodo} ${caminho} → ${res.status()}`);
    }
  }
  expect(medidas).toBeGreaterThan(400);
  expect(abertas).toEqual([]);
});

/** Toda chave que o exemplo mostra existe na resposta de verdade. */
function chavesQueFaltam(doc: unknown, real: unknown, onde = "data"): string[] {
  if (Array.isArray(doc)) {
    if (!Array.isArray(real)) return [onde];
    return doc.length && real.length ? chavesQueFaltam(doc[0], real[0], `${onde}[]`) : [];
  }
  // As chaves de custom_fields são de cada empresa: não há o que conferir.
  if (doc === null || typeof doc !== "object" || onde.endsWith("custom_fields")) return [];
  if (real === null || typeof real !== "object") return [onde];
  return Object.entries(doc).flatMap(([k, v]) =>
    k in real
      ? chavesQueFaltam(v, (real as Record<string, unknown>)[k], `${onde}.${k}`)
      : [`${onde}.${k}`],
  );
}

test("os exemplos da documentação são o que a API devolve", async ({ request }) => {
  const headers = com(
    await chaveNoBanco(["mcp:read", "mcp:write", "config:read", "config:write", "role:admin"]),
  );
  const alvo = { ...nossa };
  const chamar = (r: APIRequestContext, id: string, data?: Record<string, unknown>) => {
    const e = ENDPOINTS.find((x) => x.id === id)!;
    const caminho = e.caminho
      .replace("{version_id}", alvo.versao)
      .replace(
        "{id}",
        e.caminho.includes("/leads/")
          ? alvo.lead
          : e.caminho.includes("/agents/")
            ? alvo.agente
            : alvo.conversa,
      );
    return r.fetch(caminho, {
      method: e.metodo,
      headers: {
        ...headers,
        ...(e.parametros.some((p) => p.nome === "Idempotency-Key")
          ? { "Idempotency-Key": randomUUID() }
          : {}),
      },
      ...(e.arquivo
        ? {
            multipart: {
              file: {
                name: e.arquivo,
                mimeType: "application/pdf",
                buffer: Buffer.from("%PDF-1.4\n%%EOF"),
              },
            },
          }
        : e.corpo
          ? { data: { ...e.corpo, ...data } }
          : {}),
    });
  };

  // Publicar, testar e pausar campanha dependem de número conectado, do modelo de IA e de uma campanha:
  // aqui se confere que a recusa é uma das documentadas.
  const dependeDeFora = new Set(["publicar-versao", "testar-versao", "operar-prospeccao"]);
  const ordem = [...ENDPOINTS].sort(
    (a, b) => Number(a.id === "arquivar-agente") - Number(b.id === "arquivar-agente"),
  );
  for (const e of ordem) {
    const extra =
      e.id === "enviar-mensagem"
        ? { conversation_id: alvo.conversa }
        : e.id === "criar-agente"
          ? { name: `Pela API ${MARCA}` }
          : e.id === "publicar-versao"
            ? { version_id: alvo.versao }
            : e.id === "abrir-conversa"
              ? { phone_number: `+55118${Math.floor(1e7 + Math.random() * 8.9e7)}` }
              : undefined;
    const res = await chamar(request, e.id, extra);
    const texto = await res.text();
    const corpo = JSON.parse(texto);
    expect.soft(res.headers()["x-request-id"], e.id).toBeTruthy();
    if (dependeDeFora.has(e.id) && res.status() !== e.resposta.status) {
      expect
        .soft(
          e.erros.map((x) => `${x.status} ${x.codigo}`),
          `${e.id}: ${texto}`,
        )
        .toContain(`${res.status()} ${corpo.error.code}`);
      continue;
    }
    expect.soft(res.status(), `${e.id}: ${texto}`).toBe(e.resposta.status);
    expect
      .soft(chavesQueFaltam((e.resposta.corpo as { data: unknown }).data, corpo.data), e.id)
      .toEqual([]);
  }

  // Nome de agente repetido é conflito explicado, ao criar e ao renomear.
  for (const id of ["criar-agente", "atualizar-agente"]) {
    const repetido = await chamar(request, id, { name: `Pela API ${MARCA}` });
    expect([id, repetido.status(), await erro(repetido)]).toEqual([id, 409, "conflict"]);
  }

  // Validação, corpo malformado e cursor: os códigos escritos na página.
  const invalido = await request.post("/api/v1/messages", {
    headers,
    data: { conversation_id: "x" },
  });
  expect([invalido.status(), await erro(invalido)]).toEqual([422, "validation_error"]);
  expect((await invalido.json()).error.details.fieldErrors.conversation_id).toBeTruthy();
  const cursor = await request.get("/api/v1/contacts?cursor=zzz", { headers });
  expect([cursor.status(), await erro(cursor)]).toEqual([400, "invalid_cursor"]);

  // Mesma chave de idempotência: a mesma resposta, sem repetir a ação.
  const repetida = { ...headers, "Idempotency-Key": randomUUID() };
  const rascunho = { headers: repetida, data: { texto: "Sua fatura vence amanhã." } };
  const primeira = await request.post(`/api/v1/conversations/${nossa.conversa}/drafts`, rascunho);
  const segunda = await request.post(`/api/v1/conversations/${nossa.conversa}/drafts`, rascunho);
  expect((await segunda.json()).data).toEqual((await primeira.json()).data);
});

test("a paginação documentada percorre tudo, sem repetir e sem pular", async ({ request }) => {
  const headers = com(await chaveNoBanco(["contacts:read"]));
  const marca = `Pg${MARCA}`;
  const { error } = await db.from("contacts").insert(
    // Vírgula, aspas e parêntese no nome: é o que quebrava a página seguinte ao ordenar por nome.
    ['Ana, "a" (1)', "Bia", "Caio, x", "Duda)", "Eva"].map((n, i) => ({
      organization_id: creds.org_id,
      display_name: `${marca} ${n}`,
      phone_number: `+5511970${String(Date.now()).slice(-5)}${i}`,
    })),
  );
  if (error) throw error;
  for (const ordem of ["display_name", "created_at", "last_won_at"]) {
    const vistos: string[] = [];
    let cursor: string | null = null;
    do {
      const pagina: APIResponse = await request.get(
        `/api/v1/contacts?search=${marca}&limit=2&order_by=${ordem}&order_dir=asc${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
        { headers },
      );
      expect(pagina.status(), await pagina.text()).toBe(200);
      const { data, meta } = await pagina.json();
      vistos.push(...data.map((c: { id: string }) => c.id));
      cursor = meta.has_more ? meta.cursor : null;
    } while (cursor);
    expect(vistos, ordem).toHaveLength(5);
    expect(new Set(vistos).size, ordem).toBe(5);
  }
});

test("a documentação abre sem sessão e cabe no celular, nos dois temas", async ({ browser }) => {
  for (const { nome, largura, tema } of [
    { nome: "claro", largura: 1440, tema: "light" as const },
    { nome: "escuro", largura: 1440, tema: "dark" as const },
    { nome: "celular", largura: 390, tema: "light" as const },
  ]) {
    const contexto = await browser.newContext({
      viewport: { width: largura, height: 900 },
      colorScheme: tema,
      locale: "pt-BR",
    });
    await contexto.addInitScript((t) => localStorage.setItem("theme", t), tema);
    const page = await contexto.newPage();
    const res = await page.goto("/developer/documentation");
    expect(res!.status()).toBe(200);
    expect(new URL(page.url()).pathname).toBe("/developer/documentation");
    await expect(
      page.getByRole("heading", { level: 1, name: "Documentação da API" }),
    ).toBeVisible();
    for (const e of ENDPOINTS) await expect(page.locator(`article#${e.id}`)).toHaveCount(1);
    const sobra = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(sobra, `${nome}: a página não rola para o lado`).toBeLessThanOrEqual(0);
    await page.screenshot({ path: path.join(EVIDENCIA, `documentacao-${nome}.png`) });
    await page.locator("#enviar-mensagem").scrollIntoViewIfNeeded();
    await page
      .locator("article#enviar-mensagem")
      .getByRole("button", { name: "JavaScript" })
      .click();
    await expect(page.locator("article#enviar-mensagem pre").first()).toContainText("await fetch(");
    await page.locator("article#enviar-mensagem").evaluate((el) => el.scrollIntoView());
    await page.screenshot({ path: path.join(EVIDENCIA, `endpoint-${nome}.png`) });
    await contexto.close();
  }
});

test("chaves inventadas em sequência: a quinta repetição da mesma para em 429", async ({
  request,
}) => {
  const falsa = com(`dsk_11111111_${randomBytes(32).toString("base64url")}`);
  const codigos: number[] = [];
  for (let i = 0; i < 7; i++)
    codigos.push((await request.get("/api/v1/contacts", { headers: falsa })).status());
  expect(codigos[0]).toBe(401);
  const ultima = await request.get("/api/v1/contacts", { headers: falsa });
  expect(ultima.status()).toBe(429);
  expect(await erro(ultima)).toBe("rate_limited");
  expect(Number(ultima.headers()["retry-after"])).toBeGreaterThan(0);
});

test.afterAll(async () => {
  await db
    .from("api_tokens")
    .delete()
    .eq("organization_id", creds.org_id)
    .in("name", [`e2e ${MARCA}`, `Site ${MARCA}`]);
  if (outra) await db.from("organizations").delete().eq("id", outra.org);
});
