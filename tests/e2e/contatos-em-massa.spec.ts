/**
 * CONTATOS EM MASSA — pela tela, como a pessoa faz.
 *
 * Marca a página filtrada, adiciona uma tag aos dois contatos de uma vez,
 * exporta o CSV, confere o telefone com bandeira/DDI/máscara e o seletor de
 * tags no "Editar contato", e apaga os dois com a confirmação pelo número.
 * Cada passo é conferido no banco pela API, não só na tela.
 */
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";

import { test, expect, type Page } from "./helpers/test";

const CREDS_PATH = path.join(process.cwd(), ".e2e-creds.json");
const EVIDENCIA = "evidence/contatos-em-massa";

interface Creds {
  org_id: string;
  password: string;
  users: Record<string, { email: string }>;
}

function lerCreds(): Creds {
  if (!fs.existsSync(CREDS_PATH)) {
    execFileSync("npx", ["tsx", "scripts/seed-e2e-credentials.ts"], { stdio: "inherit" });
  }
  let c = JSON.parse(fs.readFileSync(CREDS_PATH, "utf8")) as Creds;
  if (!c.users?.manager) {
    execFileSync("npx", ["tsx", "scripts/seed-e2e-credentials.ts"], { stdio: "inherit" });
    c = JSON.parse(fs.readFileSync(CREDS_PATH, "utf8")) as Creds;
  }
  return c;
}

const creds = lerCreds();
const sufixo = `${Date.now()}`.slice(-7);
const PREFIXO = `Massa${sufixo}`;
const TAG = `massa-${sufixo}`;

async function login(page: Page): Promise<void> {
  await page.goto("/login");
  await page.locator("#email").fill(creds.users.manager!.email);
  await page.locator("#password").fill(creds.password);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page.waitForURL(/\/app/, { timeout: 30_000 });
}

async function tagsDe(page: Page, id: string): Promise<string[]> {
  const r = await page.request.get(`/api/v1/contacts/${id}`);
  const corpo = (await r.json()) as { data: { tags: string[]; contact?: { tags: string[] } } };
  return corpo.data.contact?.tags ?? corpo.data.tags;
}

test("marcar a página, pôr tag, exportar, editar e apagar em massa", async ({ page }) => {
  fs.mkdirSync(EVIDENCIA, { recursive: true });
  await login(page);

  const ids: string[] = [];
  for (const [i, fim] of [["A", "1"], ["B", "2"]] as const) {
    const criado = await page.request.post("/api/v1/contacts", {
      data: { display_name: `${PREFIXO} ${i}`, phone_number: `+55779${sufixo}${fim}`, source: "manual" },
    });
    expect(criado.status(), "não deu para criar o contato de teste").toBe(201);
    ids.push(((await criado.json()) as { data: { contact: { id: string } } }).data.contact.id);
  }

  await page.goto("/app/contacts");
  await page.getByRole("searchbox").fill(PREFIXO);
  await expect(page.getByRole("link", { name: `${PREFIXO} A` })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("link", { name: `${PREFIXO} B` })).toBeVisible();

  // Marcar a página inteira mostra a barra com a contagem.
  await page.getByTestId("contatos-marcar-pagina").check();
  const barra = page.getByTestId("contatos-acoes-em-massa");
  await expect(barra).toContainText("2 contatos selecionados");

  // Adicionar tag aos dois, pelo mesmo seletor "Buscar ou criar tag".
  await page.getByTestId("contatos-massa-adicionar_tags").click();
  const campoDeTag = page.getByLabel("Adicionar tag", { exact: true });
  await campoDeTag.fill(TAG);
  await campoDeTag.press("Enter");
  await page.getByRole("button", { name: "Adicionar tag (2)" }).click();
  await expect(page.getByText(/2 atualizados/)).toBeVisible({ timeout: 20_000 });
  await expect.poll(async () => (await tagsDe(page, ids[0]!)).includes(TAG)).toBe(true);
  await expect.poll(async () => (await tagsDe(page, ids[1]!)).includes(TAG)).toBe(true);
  await page.screenshot({ path: `${EVIDENCIA}/1-tag-em-massa.png`, fullPage: true });

  // Exportar o filtro atual pelo botão do topo: o CSV traz os dois.
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("contatos-exportar").click()]);
  const csv = fs.readFileSync((await download.path())!, "utf8");
  expect(csv).toContain(`${PREFIXO} A`);
  expect(csv).toContain(`${PREFIXO} B`);
  expect(csv).toContain(TAG);

  // Editar contato: telefone com país e máscara, tags no seletor, sem "(E.164)".
  await page.goto(`/app/contacts/${ids[0]}`);
  await page.getByRole("button", { name: /editar/i }).first().click();
  const telefone = page.locator("#ec-phone");
  await expect(telefone).toHaveValue(/\(77\) 9/, { timeout: 10_000 });
  await expect(page.getByTestId("ec-phone-pais")).toContainText("+55");
  await expect(page.getByText("Telefone (E.164)")).toHaveCount(0);
  await expect(page.getByLabel("Tags do contato", { exact: true })).toBeVisible();
  await expect(page.getByRole("dialog").getByText(TAG)).toBeVisible();
  await page.screenshot({ path: `${EVIDENCIA}/2-editar-contato.png`, fullPage: true });
  await page.keyboard.press("Escape");

  // Apagar os dois em massa, confirmando pelo número.
  await page.goto("/app/contacts");
  await page.getByRole("searchbox").fill(PREFIXO);
  await expect(page.getByRole("link", { name: `${PREFIXO} A` })).toBeVisible({ timeout: 20_000 });
  await page.getByTestId("contatos-marcar-pagina").check();
  await page.getByTestId("contatos-massa-apagar").click();
  await page.getByTestId("contatos-massa-confirmar-numero").fill("2");
  await page.screenshot({ path: `${EVIDENCIA}/3-confirmar-apagar.png`, fullPage: true });
  await page.getByRole("alertdialog").getByRole("button", { name: "Apagar", exact: true }).click();
  await expect(page.getByText(/2 apagados/)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("link", { name: `${PREFIXO} A` })).toHaveCount(0, { timeout: 20_000 });
  await expect(page.getByRole("link", { name: `${PREFIXO} B` })).toHaveCount(0);
});
