/**
 * Spec 23 pela tela: o administrador cria um departamento com um canal e "Sem acesso" a Contatos, põe a Ana nele,
 * e a Ana deixa de ver o outro canal, o menu de Contatos e a página por URL. Depois um ajuste individual vence o
 * departamento e "Restaurar do departamento" o desfaz. Evidência em claro, escuro e 390px.
 */
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";

import { createClient } from "@supabase/supabase-js";

import { expect, test, type Page } from "./helpers/test";
import { credenciaisSupabaseDeTeste } from "../../scripts/lib/env-de-teste";

const credentials = credenciaisSupabaseDeTeste();
const db = createClient(credentials.url, credentials.serviceRole, { auth: { persistSession: false } });
const password = `Local-${randomUUID()}!`;
const evidence = "evidence/departamentos-permissoes";

test.use({ trace: "on" });
test.describe.configure({ timeout: 240_000 });

async function insert(table: string, value: Record<string, unknown>): Promise<string> {
  const { data, error } = await db.from(table).insert(value).select("id").single();
  if (error) throw error;
  return data.id as string;
}

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel(/e-?mail/i).fill(email);
  await page.getByLabel(/senha/i).fill(password);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page.waitForURL(/\/app(?:\/|$)/, { timeout: 60_000 });
}

const nav = (page: Page) => page.getByRole("navigation", { name: "Navegação principal" });

test("departamento limita canal e módulo; ajuste vence e restaura", async ({ browser }) => {
  const s = randomUUID().slice(0, 8);
  const adminEmail = `admin-${s}@invariant.test`;
  const anaEmail = `ana-${s}@invariant.test`;
  const ids: Record<string, string> = {};
  for (const [k, email, nome] of [["admin", adminEmail, "Administradora"], ["ana", anaEmail, "Ana Atendente"]] as const) {
    const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: nome } });
    if (error || !data.user) throw error;
    ids[k] = data.user.id;
  }
  const org = await insert("organizations", {
    slug: `departamentos-${s}`, display_name: `Departamentos ${s}`, legal_name: `Departamentos ${s}`, onboarded_at: new Date().toISOString(),
  });
  for (const [k, role] of [["admin", "admin"], ["ana", "agent"]] as const) {
    await insert("user_organizations", { organization_id: org, user_id: ids[k], role, accepted_at: new Date().toISOString() });
  }
  const canal = async (nome: string) =>
    insert("channel_sessions", { organization_id: org, waha_session_name: `dep-${randomUUID()}`, display_name: nome, status: "STOPPED", webhook_secret_encrypted: "\\x00" });
  const norte = await canal("Canal Norte");
  const sul = await canal("Canal Sul");
  for (const [nome, ch, fone] of [["Cliente do Norte", norte, "+5511900000001"], ["Cliente do Sul", sul, "+5511900000002"]] as const) {
    const contato = await insert("contacts", { organization_id: org, name: nome, display_name: nome, phone_number: fone });
    const conversa = await insert("conversations", { organization_id: org, contact_id: contato, channel_session_id: ch, status: "open" });
    await insert("messages", {
      organization_id: org, contact_id: contato, conversation_id: conversa, channel_session_id: ch, direction: "inbound",
      type: "text", body: `Olá, sou o ${nome}`, status: "delivered", external_id: `dep-${randomUUID()}`, sent_at: new Date().toISOString(),
    });
  }

  mkdirSync(evidence, { recursive: true });
  const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const anaCtx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const admin = await adminCtx.newPage();
  const ana = await anaCtx.newPage();
  try {
    // Antes: sem departamento, a Ana vê as duas conversas (sem responsável) e o menu de Contatos.
    await login(ana, anaEmail);
    await ana.goto("/app/inbox");
    await expect(ana.getByText("Cliente do Norte").first()).toBeVisible({ timeout: 30_000 });
    await expect(ana.getByText("Cliente do Sul").first()).toBeVisible();
    await expect(nav(ana).getByRole("link", { name: "Contatos", exact: true })).toBeVisible();

    // O administrador chega pela porta da Equipe e cria o departamento.
    await login(admin, adminEmail);
    await admin.goto("/app/team");
    await admin.getByRole("link", { name: "Departamentos" }).click();
    await admin.waitForURL("**/app/team/departments");
    await admin.getByRole("button", { name: "Novo departamento" }).click();
    const dialog = admin.getByRole("dialog");
    await dialog.getByLabel("Nome").fill("Vendas Norte");
    await dialog.getByRole("combobox", { name: "O que vê em Contatos" }).click();
    await admin.getByRole("option", { name: "Sem acesso" }).click();
    await dialog.getByRole("combobox", { name: "Canais (números de atendimento)" }).click();
    await admin.getByRole("option", { name: "Só os selecionados" }).click();
    await dialog.getByRole("checkbox", { name: /Canal Norte/ }).check();
    await admin.screenshot({ path: `${evidence}/01-editor-claro.png` });
    await dialog.getByRole("button", { name: "Salvar" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(admin.getByText("Vendas Norte")).toBeVisible();

    // Põe a Ana no departamento.
    await admin.goto(`/app/team/${ids.ana}/permissions`);
    await admin.getByRole("combobox", { name: "Departamento" }).click();
    await admin.getByRole("option", { name: "Vendas Norte" }).click();
    await admin.getByRole("button", { name: "Salvar permissões" }).click();
    await expect.poll(async () => (await db.from("user_organizations").select("department_id").eq("user_id", ids.ana).single()).data?.department_id).toBeTruthy();
    await admin.screenshot({ path: `${evidence}/02-pessoa-claro.png`, fullPage: true });

    // Depois: só o Canal Norte, sem Contatos no menu, a página e a API recusam.
    await ana.goto("/app/inbox");
    await expect(ana.getByText("Cliente do Norte").first()).toBeVisible({ timeout: 30_000 });
    await expect(ana.getByText("Cliente do Sul")).toHaveCount(0);
    await expect(nav(ana).getByRole("link", { name: "Contatos", exact: true })).toHaveCount(0);
    await ana.goto("/app/contacts");
    await expect(ana.getByRole("heading", { name: "Você não tem acesso a esta área." })).toBeVisible();
    expect((await ana.request.get("/api/v1/contacts")).status()).toBe(403);
    await ana.screenshot({ path: `${evidence}/03-sem-acesso-claro.png` });

    // Ajuste individual vence: Contatos volta para a Ana; "Restaurar do departamento" desfaz.
    await admin.getByRole("combobox", { name: "O que vê em Contatos" }).click();
    await admin.getByRole("option", { name: /^Todos/ }).click();
    await expect(admin.getByText("Ajustado").first()).toBeVisible();
    await admin.getByRole("button", { name: "Salvar permissões" }).click();
    await expect.poll(async () => (await db.from("user_organizations").select("permission_overrides").eq("user_id", ids.ana).single()).data?.permission_overrides).toBeTruthy();
    await ana.goto("/app/contacts");
    await expect(ana.getByRole("heading", { name: "Você não tem acesso a esta área." })).toHaveCount(0);
    await admin.getByRole("button", { name: "Restaurar do departamento" }).click();
    await admin.getByRole("button", { name: "Salvar permissões" }).click();
    await expect.poll(async () => (await db.from("user_organizations").select("permission_overrides").eq("user_id", ids.ana).single()).data?.permission_overrides).toBeNull();

    // Tema escuro e 390px, nas duas telas novas.
    await admin.evaluate(() => localStorage.setItem("deskcomm-theme", "dark"));
    await admin.reload();
    await expect.poll(() => admin.evaluate(() => document.documentElement.getAttribute("data-theme"))).toBe("dark");
    await admin.screenshot({ path: `${evidence}/04-pessoa-escuro.png`, fullPage: true });
    await admin.goto("/app/team/departments");
    await admin.getByRole("button", { name: "Editar" }).first().click();
    await admin.screenshot({ path: `${evidence}/05-editor-escuro.png` });
    await admin.keyboard.press("Escape");
    for (const [rota, nome] of [["/app/team/departments", "06-departamentos-390"], [`/app/team/${ids.ana}/permissions`, "07-pessoa-390"]] as const) {
      await admin.setViewportSize({ width: 390, height: 844 });
      await admin.goto(rota);
      await expect(admin.getByRole("heading", { level: 1 })).toBeVisible();
      expect(await admin.evaluate(() => document.body.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
      await admin.screenshot({ path: `${evidence}/${nome}.png`, fullPage: true });
    }
  } finally {
    await adminCtx.close();
    await anaCtx.close();
    await db.from("organizations").delete().eq("id", org);
    for (const id of Object.values(ids)) await db.auth.admin.deleteUser(id);
  }
});
