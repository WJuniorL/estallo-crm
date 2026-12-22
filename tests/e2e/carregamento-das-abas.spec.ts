/**
 * CARREGAMENTO DAS ABAS, provado pela tela (docs/design-system/27-carregamento.md).
 *
 * O que só a tela responde: o clique numa aba responde na hora, mesmo com o servidor
 * lento, e quem espera o funil carregar vê um esqueleto, não um texto solto. O servidor
 * é atrasado DE PROPÓSITO (rota com espera), porque num banco local tudo responde em
 * milissegundos e a falha — clique que parece morto — não apareceria.
 *
 * Pré-requisitos: `pnpm e2e:env && pnpm e2e:build`, depois
 *   pnpm exec playwright test tests/e2e/carregamento-das-abas.spec.ts
 */
import * as fs from "node:fs";
import * as path from "node:path";

import { lerCreds, loginComoAdmin } from "./helpers/login-admin";
import { expect, test, type Page } from "./helpers/test";

const EVIDENCIA = path.join(process.cwd(), "evidence", "carregamento-das-abas");
fs.mkdirSync(EVIDENCIA, { recursive: true });

const creds = lerCreds();
const ESPERA_DO_SERVIDOR_MS = 2_500;
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Todo pedido de página do Next (`_rsc`) demora: é o que a troca de aba antiga esperava. */
async function servidorLento(page: Page): Promise<{ pedidos: () => number }> {
  let n = 0;
  await page.route(/[?&]_rsc=/, async (rota) => {
    n++;
    await espera(ESPERA_DO_SERVIDOR_MS);
    await rota.continue();
  });
  return { pedidos: () => n };
}

// O login do admin espera a janela do código MFA (até ~30 s) e há atrasos de propósito.
test.describe.configure({ timeout: 120_000 });

test.describe("carregamento das abas", () => {
  test("Configurações: a aba troca na hora, sem esperar o servidor", async ({ page }) => {
    await loginComoAdmin(page, creds);
    await page.goto("/app/settings");
    await expect(page.getByRole("heading", { name: "Configurações", level: 1 })).toBeVisible();

    const lento = await servidorLento(page);
    const crm = page.getByRole("tab", { name: "CRM" });
    await expect(crm).toHaveAttribute("aria-selected", "false");

    await crm.click();

    // Bem abaixo da espera do servidor: se a troca dependesse dele, isto estouraria.
    await expect(crm).toHaveAttribute("aria-selected", "true", { timeout: 600 });
    await expect(page).toHaveURL(/\/app\/settings\?aba=crm/);
    expect(lento.pedidos(), "trocar de aba não pode ir ao servidor").toBe(0);

    await page.screenshot({ path: path.join(EVIDENCIA, "01-configuracoes-aba-imediata.png"), fullPage: true });
  });

  test("Configuração do funil: esqueleto enquanto carrega, e «Abrindo…» ao ir para Campos", async ({ page }) => {
    await loginComoAdmin(page, creds);

    // O corpo da tela espera a configuração do funil: segura essa resposta.
    await page.route(/\/api\/v1\/pipelines\/[^/]+\/config/, async (rota) => {
      await espera(ESPERA_DO_SERVIDOR_MS);
      await rota.continue();
    });
    await page.goto("/app/settings/tenant/pipelines");

    const carregando = page.getByTestId("config-carregando");
    await expect(carregando).toBeVisible();
    await expect(carregando.locator("[data-esqueleto]").first()).toBeVisible();
    await expect(carregando).toHaveAttribute("aria-busy", "true");
    await page.screenshot({ path: path.join(EVIDENCIA, "02-funil-esqueleto.png"), fullPage: true });

    // Chegou: o esqueleto some.
    await expect(carregando).toHaveCount(0, { timeout: 15_000 });

    // Navegar para Campos é uma ida ao servidor: o botão mostra que está abrindo.
    await page.getByRole("tab", { name: "Campos do lead" }).click();
    await servidorLento(page);
    const abrir = page.getByTestId("abrir-campos");
    await abrir.click();

    await expect(abrir).toBeDisabled({ timeout: 800 });
    await expect(abrir).toHaveAttribute("aria-busy", "true");
    await expect(abrir).toContainText("Abrindo…");
    await page.screenshot({ path: path.join(EVIDENCIA, "03-funil-abrindo-campos.png"), fullPage: true });

    await page.waitForURL(/\/app\/crm\/campos/, { timeout: 20_000 });
  });
});
