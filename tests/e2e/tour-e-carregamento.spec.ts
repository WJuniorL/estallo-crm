/**
 * E2E [P0] — a primeira entrada de quem está no TESTE GRÁTIS, pela tela:
 *   1. o tour abre sozinho, percorre as telas e não volta depois de visto;
 *   2. "Rever o tour" no menu da pessoa o abre de novo;
 *   3. ir de uma página de Configurações para OUTRA mostra o esqueleto na hora,
 *      com o servidor atrasado de propósito (era a "tela congelada");
 *   4. com o plano vencido, o aviso de renovação abre ao entrar;
 *   5. o ícone da aba do navegador existe nos endereços que os navegadores procuram.
 * Autocontida: cria empresa, pessoa e plano, e apaga tudo no fim.
 */
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";

import { criarPessoa, db, diasAtras, entrar, fotografarChaves, inserir, restaurarChaves, type FotoDasChaves } from "./helpers/cobranca";
import { expect, test } from "./helpers/test";

const EVIDENCIA = "evidence/tour-e-carregamento";
const sufixo = randomUUID().slice(0, 8);
let foto: FotoDasChaves;
let org = "";
let plano = "";
let pessoa: { id: string; email: string };

test.describe.configure({ mode: "serial", timeout: 120_000 });

test.beforeAll(async () => {
  mkdirSync(EVIDENCIA, { recursive: true });
  foto = await fotografarChaves();
  const liga = await db.from("platform_config").upsert(
    { chave: "MODULO_COBRANCA", valor: "ligado", eh_segredo: false, semeado_do_env: false },
    { onConflict: "chave" },
  );
  if (liga.error) throw liga.error;
  pessoa = await criarPessoa("tour", sufixo, { tourVisto: false });
  org = await inserir("organizations", {
    slug: `tour-${sufixo}`, display_name: "Clínica Aurora", legal_name: "Clínica Aurora", onboarded_at: new Date().toISOString(),
  });
  const vinculo = await db.from("user_organizations").insert({
    organization_id: org, user_id: pessoa.id, role: "admin", accepted_at: new Date().toISOString(),
  });
  if (vinculo.error) throw vinculo.error;
  plano = await inserir("cobranca_planos", { nome: `Profissional ${sufixo}`, preco_cents: 29700, intervalo: "mes", max_assentos: 5, max_canais: 3 });
  const assina = await db.from("cobranca_assinaturas").insert({
    organization_id: org, plano_id: plano, estado: "trial", trial_ate: new Date(Date.now() + 5.5 * 86_400_000).toISOString(),
  });
  if (assina.error) throw assina.error;
});

test.afterAll(async () => {
  if (org) await db.from("organizations").delete().eq("id", org);
  if (plano) await db.from("cobranca_planos").delete().eq("id", plano);
  if (pessoa) await db.auth.admin.deleteUser(pessoa.id);
  if (foto) await restaurarChaves(foto);
});

test("o tour abre na primeira entrada, percorre as telas e não volta", async ({ page }) => {
  await entrar(page, pessoa.email);
  const tour = page.getByTestId("tour-de-boas-vindas");
  await expect(tour).toBeVisible();
  await expect(tour).toContainText("Boas-vindas ao seu CRM");
  await page.screenshot({ path: `${EVIDENCIA}/01-tour-inicio.png` });

  await tour.getByRole("button", { name: "Começar o tour" }).click();
  await expect(tour).toContainText("Conecte seu WhatsApp");
  await page.waitForURL("**/app/connections");
  await expect(page.locator("[data-tour-destaque]")).toBeVisible();
  await expect(page.locator("main [data-esqueleto]")).toHaveCount(0, { timeout: 15_000 });
  await page.screenshot({ path: `${EVIDENCIA}/02-tour-conexoes.png` });

  const proximo = tour.getByRole("button", { name: "Próximo" });
  const ultimo = tour.getByRole("button", { name: "Conectar meu WhatsApp" });
  for (let i = 3; i < 12 && !(await ultimo.isVisible()); i++) {
    const titulo = await tour.getByRole("heading").textContent();
    await proximo.click();
    await expect(tour.getByRole("heading")).not.toHaveText(titulo ?? "");
    // A foto espera a tela de verdade chegar atrás do cartão.
    await expect(page.locator("main [data-esqueleto]")).toHaveCount(0, { timeout: 15_000 });
    await page.screenshot({ path: `${EVIDENCIA}/${String(i).padStart(2, "0")}-tour.png` });
  }
  await ultimo.click();
  await page.waitForURL("**/app/connections");
  await expect(tour).toHaveCount(0);

  await expect
    .poll(async () => (await db.auth.admin.getUserById(pessoa.id)).data.user?.user_metadata?.tour_visto_em)
    .toBeTruthy();
  await page.goto("/app/inbox");
  await expect(page.locator("main").first()).toBeVisible();
  await expect(tour).toHaveCount(0);
});

test("o tour reabre pelo menu da pessoa e cabe no celular", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await entrar(page, pessoa.email);
  await page.goto("/app/inbox");
  await page.getByRole("button", { name: "Menu do usuário" }).click();
  await page.getByRole("menuitem", { name: "Rever o tour" }).click();
  const tour = page.getByTestId("tour-de-boas-vindas");
  await expect(tour).toBeVisible();
  await tour.getByRole("button", { name: "Começar o tour" }).click();
  await expect(tour).toContainText("Conecte seu WhatsApp");
  await page.waitForURL("**/app/connections");
  const caixa = (await tour.boundingBox())!;
  expect(caixa.x).toBeGreaterThanOrEqual(0);
  expect(caixa.x + caixa.width).toBeLessThanOrEqual(390);
  expect(caixa.y + caixa.height).toBeLessThanOrEqual(844);
  await page.screenshot({ path: `${EVIDENCIA}/20-tour-celular.png` });
  await tour.getByRole("button", { name: "Pular tour" }).click();
  await expect(tour).toHaveCount(0);
});

test("de uma página de Configurações para outra, o esqueleto aparece na hora", async ({ page }) => {
  await entrar(page, pessoa.email);
  await page.goto("/app/settings/tenant");
  const verPlano = page.getByRole("link", { name: "Ver o plano" });
  await expect(verPlano).toBeVisible();
  await page.waitForLoadState("networkidle").catch(() => {});

  await page.route(/[?&]_rsc=/, async (rota) => {
    await new Promise((r) => setTimeout(r, 3_000));
    await rota.continue();
  });
  await verPlano.click();
  await expect(page.locator("main [data-esqueleto]").first()).toBeVisible({ timeout: 1_000 });
  await page.screenshot({ path: `${EVIDENCIA}/21-configuracoes-esqueleto.png` });

  await expect(page.getByRole("heading", { name: "Plano e cobrança" })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator("main [data-esqueleto]")).toHaveCount(0);
});

test("Plano e cobrança nos dois temas e no celular, sem rolagem lateral", async ({ page }) => {
  await entrar(page, pessoa.email);
  for (const [nome, largura, tema] of [
    ["claro", 1440, "light"], ["escuro", 1440, "dark"], ["celular", 390, "light"],
  ] as const) {
    await page.setViewportSize({ width: largura, height: 900 });
    await page.goto("/app/settings/billing");
    await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), tema);
    await expect(page.getByRole("heading", { name: "Plano e cobrança" })).toBeVisible();
    const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(sobra, nome).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `${EVIDENCIA}/30-plano-${nome}.png`, fullPage: true });
  }
});

test("com o plano vencido, o aviso abre ao entrar e, fechado, deixa consultar", async ({ page }) => {
  const suspende = await db.rpc("fn_suspender_organizacao", {
    p_org: org, p_kind: "cobranca", p_motivo: "e2e: teste vencido", p_ator: pessoa.id,
  });
  if (suspende.error) throw suspende.error;
  const vence = await db.from("cobranca_assinaturas")
    .update({ estado: "em_atraso", trial_ate: diasAtras(20), vencida_desde: diasAtras(20) }).eq("organization_id", org);
  if (vence.error) throw vence.error;

  await entrar(page, pessoa.email);
  const aviso = page.getByRole("dialog", { name: "Seu plano está expirado" });
  await expect(aviso).toBeVisible();
  await expect(page.getByTestId("tour-de-boas-vindas")).toHaveCount(0);
  await page.screenshot({ path: `${EVIDENCIA}/40-plano-expirado-ao-entrar.png` });

  await page.keyboard.press("Escape");
  await expect(aviso).toHaveCount(0);
  // Trocar de tela pelo menu não reabre.
  await page.locator('nav a[href="/app/kanban"]').first().click();
  await page.waitForURL("**/app/kanban**");
  await expect(page.locator("main [data-esqueleto]")).toHaveCount(0, { timeout: 15_000 });
  await expect(aviso).toHaveCount(0);

  // Uma nova entrada reabre, e o botão leva à renovação, onde ele não atrapalha.
  await page.goto("/app/inbox");
  await expect(aviso).toBeVisible();
  await aviso.getByRole("link", { name: "Renovar ou contratar um plano" }).click();
  await page.waitForURL("**/app/settings/billing");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Plano e cobrança" })).toBeVisible();
  await expect(aviso).toHaveCount(0);
});

test("o ícone da aba responde nos endereços que os navegadores procuram", async ({ page }) => {
  for (const url of ["/favicon.ico", "/icon"]) {
    const r = await page.request.get(url);
    expect(r.status(), url).toBe(200);
    expect(r.headers()["content-type"], url).toContain("image/");
  }
  await page.goto("/");
  await expect(page.locator('link[rel~="icon"]').first()).toBeAttached();
});
