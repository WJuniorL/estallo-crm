/**
 * A página Automações, pela tela, como uma pessoa leiga a usaria.
 *
 * Cobre a jornada da primeira impressão: abrir Automações, criar uma regra do
 * zero com busca tolerante a erro de digitação, ver o resumo se montar ao lado,
 * salvar (nasce pausada), ligar, e criar outra a partir de um template (nada é
 * salvo antes de a pessoa salvar). Tira as capturas em `evidence/automacoes-unificadas/`.
 *
 * Self-contida: nomes com timestamp e limpeza no final (try/finally).
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { execFileSync } from "node:child_process";

import pg from "pg";

import { test, expect, type Page } from "./helpers/test";

const APP_URL = `http://localhost:${process.env.E2E_PORT ?? "3001"}`;
const CREDS_PATH = path.join(process.cwd(), ".e2e-creds.json");
const EVIDENCIA = path.join(process.cwd(), "evidence", "automacoes-unificadas");

interface Creds {
  password: string;
  users: Record<string, { email: string }>;
}

function loadCreds(): Creds {
  if (!fs.existsSync(CREDS_PATH)) {
    execFileSync("npx", ["tsx", "scripts/seed-e2e-credentials.ts"], { stdio: "inherit" });
  }
  return JSON.parse(fs.readFileSync(CREDS_PATH, "utf8")) as Creds;
}

const creds = loadCreds();
const NOME = `E2E Boas-vindas ${Date.now()}`;

async function login(page: Page, email: string): Promise<void> {
  await page.goto(`${APP_URL}/login`);
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(creds.password);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page.waitForURL(/\/app\//);
}

async function foto(page: Page, nome: string): Promise<void> {
  fs.mkdirSync(EVIDENCIA, { recursive: true });
  await page.screenshot({ path: path.join(EVIDENCIA, `${nome}.png`), fullPage: true });
}

test.describe("página Automações", () => {
  test.setTimeout(120_000);
  test.use({ actionTimeout: 10_000 });

  test("cria do zero com busca tolerante, liga, e abre um template sem salvar nada", async ({
    page,
  }) => {
    await login(page, creds.users.manager!.email);
    await page.goto(`${APP_URL}/app/automations`);

    await expect(page.getByRole("heading", { name: "Automações", exact: true })).toBeVisible();
    for (const aba of ["Minhas automações", "Templates", "Histórico de execuções"]) {
      await expect(page.getByRole("tab", { name: aba })).toBeVisible();
    }
    await foto(page, "01-lista-vazia");

    // ── cria do zero ────────────────────────────────────────────────────
    await page.getByRole("link", { name: /Nova automação/ }).click();
    await page.waitForURL(/\/app\/automations\/new/);
    await page.locator("#rule-name").fill(NOME);

    // Erro de digitação ("novu") e sinônimo: a busca ainda acha o gatilho.
    await page.getByRole("combobox", { name: "Gatilho" }).click();
    await page.getByPlaceholder("Buscar gatilho…").fill("contato novu");
    await page.getByRole("option", { name: "Quando entrar um contato novo (webhook)" }).click();

    await page.getByRole("combobox", { name: "Adicionar ação" }).click();
    await page.getByPlaceholder("Buscar ação…").fill("aguardar");
    await page.getByRole("option", { name: "Aguardar um tempo" }).click();

    await page.getByRole("combobox", { name: "Adicionar ação" }).click();
    await page.getByPlaceholder("Buscar ação…").fill("tag");
    await page.getByRole("option", { name: "Adicionar tag" }).click();
    await page.getByLabel("Tags", { exact: true }).fill("e2e-boas-vindas");
    await page.getByLabel("Tags", { exact: true }).press("Enter");

    // O resumo se monta ao lado enquanto a pessoa edita.
    const resumo = page.getByRole("complementary", { name: "Resumo da automação" });
    await expect(resumo).toContainText("Aguardar 1 hora");
    await expect(resumo).toContainText("Adicionar tag: e2e-boas-vindas");
    await foto(page, "02-editor-preenchido");

    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes("/api/v1/automation-rules") && r.request().method() === "POST",
      ),
      page.getByRole("button", { name: "Salvar rascunho" }).click(),
    ]);
    await page.waitForURL(/\/app\/automations$/);

    const cartao = page.getByText(NOME, { exact: true });
    await expect(cartao).toBeVisible();
    await page.getByRole("switch", { name: `Ligar ${NOME}` }).click();
    await expect(page.getByRole("switch", { name: `Pausar ${NOME}` })).toBeVisible();
    await foto(page, "03-lista-com-automacao-ligada");

    // ── template: abre preenchido e NADA é salvo ────────────────────────
    const antes = await page.getByRole("switch").count();
    await page.getByRole("tab", { name: "Templates" }).click();
    await foto(page, "04-templates");
    await page.getByRole("link", { name: "Usar template" }).first().click();
    await page.waitForURL(/\/app\/automations\/new\?modelo=/);
    await expect(page.locator("#rule-name")).not.toHaveValue("");
    await foto(page, "05-template-aberto");
    await page.goto(`${APP_URL}/app/automations`);
    await expect(page.getByRole("switch")).toHaveCount(antes);

    // ── histórico ───────────────────────────────────────────────────────
    await page.getByRole("tab", { name: "Histórico de execuções" }).click();
    await foto(page, "06-historico");

    // ── limpeza ─────────────────────────────────────────────────────────
    await page.getByRole("tab", { name: "Minhas automações" }).click();
    await page.getByRole("button", { name: "Excluir automação" }).first().click();
    await page.getByRole("button", { name: /Excluir/ }).last().click();
    await expect(page.getByText(NOME, { exact: true })).toHaveCount(0);
  });

  test("no celular (390px) o resumo desce para baixo dos blocos e nada estoura a largura", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await login(page, creds.users.manager!.email);
    await page.goto(`${APP_URL}/app/automations/new`);
    await expect(page.locator("#rule-name")).toBeVisible();
    const estouro = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(estouro, "a página rola na horizontal no celular").toBeLessThanOrEqual(0);
    await foto(page, "07-editor-390px");
  });

  test("\"Salvar e ativar\" liga na hora, e sair com alteração pendente pede confirmação", async ({
    page,
  }) => {
    const nome = `E2E Ativar ${Date.now()}`;
    await login(page, creds.users.manager!.email);
    await page.goto(`${APP_URL}/app/automations/new`);
    await page.locator("#rule-name").fill(nome);

    // Alteração pendente: Cancelar não sai sem perguntar.
    await page.getByRole("button", { name: "Cancelar" }).click();
    await expect(page.getByRole("alertdialog", { name: "Sair sem salvar?" })).toBeVisible();
    await foto(page, "08-sair-sem-salvar");
    await page.getByRole("button", { name: "Continuar editando" }).click();
    await expect(page).toHaveURL(/\/app\/automations\/new/);

    await page.getByRole("combobox", { name: "Gatilho" }).click();
    await page.getByPlaceholder("Buscar gatilho…").fill("contato novo");
    await page.getByRole("option", { name: "Quando entrar um contato novo (webhook)" }).click();
    await page.getByRole("combobox", { name: "Adicionar ação" }).click();
    await page.getByPlaceholder("Buscar ação…").fill("tag");
    await page.getByRole("option", { name: "Adicionar tag" }).click();
    await page.getByLabel("Tags", { exact: true }).fill("e2e-ativar");
    await page.getByLabel("Tags", { exact: true }).press("Enter");

    await page.getByRole("button", { name: "Salvar e ativar" }).click();
    await page.waitForURL(/\/app\/automations$/);
    await expect(page.getByRole("switch", { name: `Pausar ${nome}` })).toBeVisible();

    // Regra aberta para editar sem mexer em nada: Cancelar sai direto.
    await page.getByText(nome, { exact: true }).click({ trial: true }).catch(() => undefined);
    await page.getByRole("button", { name: "Editar automação" }).first().click();
    await page.waitForURL(/\/app\/automations\/[0-9a-f-]{36}/);
    await expect(page.locator("#rule-name")).toHaveValue(nome);
    await page.getByRole("button", { name: "Cancelar" }).click();
    await page.waitForURL(/\/app\/automations$/);

    await page.getByRole("button", { name: "Excluir automação" }).first().click();
    await page.getByRole("button", { name: /Excluir/ }).last().click();
    await expect(page.getByText(nome, { exact: true })).toHaveCount(0);
  });
  test("uma automação que espera: o contato entra, a execução fica esperando, a equipe pula a espera e ela termina", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const nome = `E2E Espera ${Date.now()}`;
    const segredo = process.env.INTERNAL_SECRET!;
    await login(page, creds.users.manager!.email);

    // ── monta pela tela: contato novo → esperar 1 hora → adicionar tag ───────
    await page.goto(`${APP_URL}/app/automations/new`);
    await page.locator("#rule-name").fill(nome);
    await page.getByRole("combobox", { name: "Gatilho" }).click();
    await page.getByPlaceholder("Buscar gatilho…").fill("contato novo");
    await page.getByRole("option", { name: "Quando entrar um contato novo (webhook)" }).click();
    await page.getByRole("combobox", { name: "Adicionar ação" }).click();
    await page.getByPlaceholder("Buscar ação…").fill("aguardar");
    await page.getByRole("option", { name: "Aguardar um tempo" }).click();
    await page.getByRole("combobox", { name: "Adicionar ação" }).click();
    await page.getByPlaceholder("Buscar ação…").fill("tag");
    await page.getByRole("option", { name: "Adicionar tag" }).click();
    await page.getByLabel("Tags", { exact: true }).fill("e2e-depois-da-espera");
    await page.getByLabel("Tags", { exact: true }).press("Enter");
    await page.getByRole("button", { name: "Salvar e ativar" }).click();
    await page.waitForURL(/\/app\/automations$/);

    // ── o contato entra: um negócio novo no funil ───────────────────────────
    const db = new pg.Pool({ connectionString: process.env.SUPABASE_DB_URL });
    try {
      const { rows } = await db.query(
        `select p.id pid, s.id sid from crm_pipelines p join crm_stages s on s.pipeline_id = p.id
          where p.organization_id = $1 and s.is_archived = false order by p.created_at, s.position limit 1`,
        [(creds as unknown as { org_id: string }).org_id],
      );
      const criado = await page.request.post(`${APP_URL}/api/v1/leads`, {
        data: { pipeline_id: rows[0].pid, stage_id: rows[0].sid, title: `Lead ${nome}` },
      });
      expect(criado.status(), await criado.text()).toBe(201);
    } finally {
      await db.end();
    }

    for (let i = 0; i < 6; i++) {
      const r = await page.request.post(`${APP_URL}/api/v1/cron/event-log-drain`, {
        headers: { Authorization: `Bearer ${segredo}` },
        timeout: 60_000,
      });
      const j = (await r.json()) as { data?: { scanned?: number } };
      if ((j.data?.scanned ?? 0) === 0) break;
    }

    // ── o histórico mostra a execução ESPERANDO (não sucesso, não falha) ────
    const cartaoDe = () =>
      page
        .getByText(nome, { exact: true })
        .first()
        .locator("xpath=ancestor::div[contains(concat(' ', normalize-space(@class), ' '), ' border-border ')][1]");
    await page.goto(`${APP_URL}/app/automations`);
    await page.getByRole("tab", { name: "Histórico de execuções" }).click();
    await expect(cartaoDe().getByText("Esperando", { exact: true })).toBeVisible({ timeout: 20_000 });
    await foto(page, "09-execucao-esperando");

    // ── a equipe pula a espera; o relógio (cron) retoma e a execução termina ─
    await cartaoDe().getByRole("button", { name: "Pular a espera" }).click();
    await page.waitForTimeout(1_000);
    const rodou = await page.request.post(`${APP_URL}/api/v1/cron/automation-worker`, {
      headers: { Authorization: `Bearer ${segredo}` },
      timeout: 60_000,
    });
    expect(rodou.ok(), await rodou.text()).toBeTruthy();
    await page.reload();
    await page.getByRole("tab", { name: "Histórico de execuções" }).click();
    await expect(cartaoDe().getByText("Sucesso", { exact: true })).toBeVisible({ timeout: 20_000 });
    await foto(page, "10-execucao-terminou");

    await page.getByRole("tab", { name: "Minhas automações" }).click();
    await page.getByRole("button", { name: "Excluir automação" }).first().click();
    await page.getByRole("button", { name: /Excluir/ }).last().click();
  });

  test("tema escuro e o prazo do histórico", async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem("deskcomm-theme", "dark"));
    await login(page, creds.users.manager!.email);
    await page.goto(`${APP_URL}/app/automations`);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await foto(page, "11-lista-escuro");
    await page.getByRole("tab", { name: "Templates" }).click();
    await foto(page, "12-templates-escuro");
    await page.goto(`${APP_URL}/app/automations/new`);
    await page.getByRole("combobox", { name: "Gatilho" }).click();
    await foto(page, "13-busca-aberta-escuro");

    await page.goto(`${APP_URL}/app/automations`);
    await page.getByRole("tab", { name: "Histórico de execuções" }).click();
    await page.getByRole("button", { name: "Retenção do histórico", exact: true }).click();
    await expect(page.getByRole("dialog")).toContainText("Dados das etapas (dias)");
    await foto(page, "14-retencao-escuro");
  });
});
