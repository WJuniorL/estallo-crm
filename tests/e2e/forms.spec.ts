/**
 * Formulários, pela tela, como quem usa: criar, corrigir os erros, compartilhar, responder sem login,
 * ver em Envios e no Kanban, a automação daquele formulário rodar e a de outro não, pausar, embutir
 * num site de outra origem (com e sem o popup de WhatsApp) e apagar.
 *
 * O "site do cliente" é um servidor HTTP de verdade noutra porta, então iframe, postMessage e
 * cabeçalhos são os reais. Nenhuma mensagem sai: a ação das automações é só "Adicionar tag".
 */
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import * as path from "node:path";

import { carregarEnvLocal } from "../../scripts/lib/env-de-teste";
import { abrirConfiguracoes } from "./helpers/configuracoes";
import { expect, test, type BrowserContext, type Page } from "./helpers/test";

const APP_URL = `http://localhost:${process.env.E2E_PORT ?? "3001"}`;
const CREDS_PATH = path.join(process.cwd(), ".e2e-creds.json");
const EVIDENCIA = path.join(process.cwd(), "evidence", "formularios");
const ts = Date.now();
const FORM = `E2E Formulário ${ts}`;
const OUTRO = `E2E Outro ${ts}`;
const REGRA = `E2E Só deste ${ts}`;
const REGRA_DO_OUTRO = `E2E Só do outro ${ts}`;
const VISITANTE = `Bia ${ts}`;
const TELEFONE = `119${String(ts).slice(-8)}`;

type Creds = { password: string; users: Record<string, { email: string }> };
function lerCreds(): Creds {
  if (!fs.existsSync(CREDS_PATH)) execFileSync("npx", ["tsx", "scripts/seed-e2e-credentials.ts"], { stdio: "inherit", shell: process.platform === "win32" });
  return JSON.parse(fs.readFileSync(CREDS_PATH, "utf8")) as Creds;
}

const foto = (page: Page, nome: string, fullPage = false) => page.screenshot({ path: path.join(EVIDENCIA, `${nome}.png`), fullPage });

async function drenar(page: Page) {
  const segredo = carregarEnvLocal().INTERNAL_SECRET;
  for (let i = 0; i < 40; i++) {
    const r = await page.request.post(`${APP_URL}/api/v1/cron/event-log-drain`, {
      headers: { Authorization: `Bearer ${segredo}` },
      timeout: 60_000,
    });
    expect(r.ok()).toBeTruthy();
    if (((await r.json()) as { data?: { scanned?: number } }).data?.scanned === 0) return;
    await page.waitForTimeout(500);
  }
  throw new Error("a fila de eventos não esvaziou");
}

async function criarRegra(page: Page, nome: string, formulario: string, tag: string) {
  await page.goto(`${APP_URL}/app/automations/new`);
  const tela = page.locator("main");
  await tela.locator("#rule-name").fill(nome);
  await tela.getByRole("combobox").first().click();
  await page.getByRole("option", { name: "Quando um formulário for enviado" }).click();
  await tela.getByRole("combobox", { name: "Formulário" }).click();
  await expect(page.getByRole("option", { name: "Qualquer formulário" })).toBeVisible();
  await page.getByRole("option", { name: formulario }).click();
  await tela.getByRole("combobox").filter({ hasText: "Adicionar ação" }).click();
  await page.getByRole("option", { name: "Adicionar tag" }).click();
  await page.getByLabel("Tags", { exact: true }).fill(tag);
  await page.getByLabel("Tags", { exact: true }).press("Enter");
  await page.getByRole("button", { name: "Salvar rascunho" }).click();
  await expect(page.getByText("Automação criada — ligue quando estiver pronta.")).toBeVisible({ timeout: 15_000 });
  await page.getByRole("switch", { name: `Ligar ${nome}` }).click();
  await expect(page.getByText("Automação ligada.")).toBeVisible({ timeout: 15_000 });
}

/** O site do cliente: uma página qualquer, noutra origem, com o HTML que o modal entregou. */
async function subirSite(html: () => string): Promise<{ server: Server; url: string }> {
  const server = createServer((_req, res) => {
    res.setHeader("content-type", "text/html; charset=utf-8");
    res.end(
      `<!doctype html><html lang="pt-BR"><body><h1>Loja da Bia</h1>${html()}<p><a id="zap" href="https://wa.me/5511900000000">Fale no WhatsApp</a></p></body></html>`,
    );
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  return { server, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/` };
}

test.describe("Formulários", () => {
  test.setTimeout(300_000);
  test.use({ actionTimeout: 15_000 });

  test("criar, compartilhar, responder, automatizar, embutir, pausar e apagar", async ({ page, browser }) => {
    fs.mkdirSync(EVIDENCIA, { recursive: true });
    const creds = lerCreds();
    let anonimo: BrowserContext | undefined;
    let embed = "";
    const site = await subirSite(() => embed);
    const errosDoConsole: string[] = [];
    page.on("console", (m) => m.type() === "error" && errosDoConsole.push(m.text()));

    try {
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.goto(`${APP_URL}/login`);
      await page.locator("#email").fill(creds.users.manager!.email);
      await page.locator("#password").fill(creds.password);
      await page.getByRole("button", { name: "Entrar", exact: true }).click();
      await page.waitForURL(/\/app\//);

      // ── Chega pelo menu: Configurações › Canais › Integrações ──
      await abrirConfiguracoes(page, "Canais");
      await page.locator('a[href="/app/forms"]').click();
      await page.waitForURL(/\/app\/forms$/);
      await page.getByRole("link", { name: "Novo formulário" }).click();
      await page.waitForURL(/\/app\/forms\/new/);

      // ── Erros: nome vazio, lista sem opção, etapa por escolher, webhook interno ──
      const salvar = page.getByRole("button", { name: "Salvar", exact: true });
      await salvar.click();
      await expect(page.locator("#form-nome-ajuda")).toHaveText("Dê um nome para o formulário.");
      await expect(page.locator("#form-nome")).toBeFocused();
      await page.locator("#form-nome").fill(FORM);

      await page.locator("#form-funil").click();
      await page.getByRole("option").nth(1).click();
      await page.getByRole("tab", { name: /^Campos/ }).click();
      await page.getByRole("button", { name: "Adicionar campo" }).click();
      await page.getByRole("button", { name: "CPF", exact: true }).click();
      await page.getByRole("button", { name: "Adicionar campo" }).click();
      await page.getByRole("button", { name: "Lista", exact: true }).click();
      await page.getByRole("button", { name: "Remover opção" }).first().click();
      await page.getByRole("button", { name: "Remover opção" }).first().click();
      await salvar.click();
      await expect(page.getByRole("tab", { name: /^Destino/ })).toHaveAttribute("data-state", "active");
      await expect(page.getByText("Escolha a etapa em que o lead entra.").first()).toBeVisible();
      await foto(page, "erro-no-destino");
      await page.locator("#form-etapa").click();
      await page.getByRole("option").first().click();
      await salvar.click();
      await expect(page.getByRole("tab", { name: /^Campos/ })).toHaveAttribute("data-state", "active");
      // O campo com problema já vem aberto, com o motivo junto dele.
      await expect(page.getByTestId("campo-do-formulario").getByText("Adicione pelo menos uma opção.")).toBeVisible();
      await page.getByRole("button", { name: "Adicionar opção" }).click();
      await page.getByRole("textbox", { name: /^Opção/ }).last().fill("Quero comprar");

      // A prévia é o formulário de verdade: o campo novo aparece nela na hora.
      const previa = page.locator("form.fp");
      await expect(previa.getByLabel("CPF")).toBeVisible();
      await expect(previa.locator("option", { hasText: "Quero comprar" })).toHaveCount(1);
      await foto(page, "campos-claro");

      await page.getByRole("tab", { name: "Aparência" }).click();
      await page.getByRole("tab", { name: "Estilo" }).click();
      const corDoBotao = () => previa.locator(".fp-botao").evaluate((e) => getComputedStyle(e).backgroundColor);
      const antes = await corDoBotao();
      await page.getByRole("button", { name: /Obsidiana/ }).click();
      expect(await corDoBotao()).not.toBe(antes);
      // O texto do campo começa depois do ícone, nunca por baixo dele.
      await page.getByRole("switch", { name: "Ícone no começo do campo" }).click();
      const folgas = await previa.locator(".fp-com-icone").evaluateAll((caixas) =>
        caixas.map((c) => {
          const campo = c.querySelector("input, textarea, select")!;
          const inicio = campo.getBoundingClientRect().left + parseFloat(getComputedStyle(campo).paddingLeft);
          return inicio - c.querySelector("svg")!.getBoundingClientRect().right;
        }),
      );
      expect(folgas.length).toBeGreaterThan(2);
      for (const folga of folgas) expect(folga).toBeGreaterThanOrEqual(6);
      await foto(page, "aparencia-claro");

      await page.getByRole("tab", { name: "Após o envio" }).click();
      await expect(page.locator("main h2, main h3").last()).toHaveText("Captura via WhatsApp");
      const webhook = page.locator("#form-webhook");
      await webhook.fill("https://127.0.0.1/coleta");
      await salvar.click();
      await expect(page.getByText(/Não dá para enviar dados a este endereço/).first()).toBeVisible({ timeout: 15_000 });
      await foto(page, "apos-o-envio-erro");
      await webhook.fill("");

      // ── Salvar abre o compartilhamento ──
      await salvar.click();
      const modal = page.getByRole("dialog", { name: "Compartilhar formulário" });
      await expect(modal).toBeVisible({ timeout: 15_000 });
      const link = await modal.getByRole("textbox", { name: "Link público" }).inputValue();
      embed = await modal.getByRole("textbox", { name: "HTML para o seu site" }).inputValue();
      expect(link).toMatch(/\/f\/[\w-]{20,}$/);
      await foto(page, "compartilhar");
      await page.keyboard.press("Escape");
      const id = /\/app\/forms\/([0-9a-f-]{36})/.exec(page.url())![1]!;

      // Outro formulário, para provar que o gatilho recorta. Pela API, com a sessão da tela.
      const este = ((await (await page.request.get(`${APP_URL}/api/v1/forms/${id}`)).json()) as { data: Record<string, unknown> }).data;
      const { name: _n, is_active, pipeline_id, stage_id, fields, config } = este;
      const criado = await page.request.post(`${APP_URL}/api/v1/forms`, {
        data: { name: OUTRO, is_active, pipeline_id, stage_id, fields, config },
        headers: { origin: APP_URL },
      });
      expect(criado.ok(), await criado.text()).toBeTruthy();

      // ── Automações ──
      await criarRegra(page, REGRA, FORM, "veio-deste");
      await foto(page, "automacoes");
      await criarRegra(page, REGRA_DO_OUTRO, OUTRO, "veio-do-outro");

      // ── O visitante, sem login ──
      anonimo = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
      await anonimo.route(/wa\.me|whatsapp\.com/, (r) => r.fulfill({ body: "whatsapp" }));
      const visita = await anonimo.newPage();
      const resposta = await visita.goto(`${link}?utm_campaign=natal`);
      expect(resposta!.headers()["x-frame-options"]).toBeUndefined();
      await expect(visita.locator("form.fp")).toBeVisible();
      await visita.getByRole("button", { name: "Enviar" }).click();
      await expect(visita.getByText("Preencha este campo.").first()).toBeVisible();
      await foto(visita, "publico-celular-erros", true);
      expect(await visita.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
      await visita.getByLabel("Nome").fill(VISITANTE);
      await visita.getByLabel("E-mail").fill(`bia-${ts}@example.com`);
      await visita.getByRole("textbox", { name: /Telefone/ }).fill(TELEFONE);
      await visita.getByLabel("CPF").fill("11111111111");
      await visita.getByLabel(/Escolha uma opção/).selectOption("Quero comprar");
      await visita.getByRole("button", { name: "Enviar" }).click();
      await expect(visita.getByText("Este CPF não é válido. Confira os números.")).toBeVisible();
      await visita.getByLabel("CPF").fill("");
      await visita.getByRole("button", { name: "Enviar" }).click();
      await expect(visita.getByText("Recebemos seus dados. Em breve entraremos em contato!")).toBeVisible({ timeout: 15_000 });
      await foto(visita, "publico-celular-sucesso", true);

      // ── Envios, o lead e a automação ──
      await drenar(page);
      await page.goto(`${APP_URL}/app/forms`);
      const cartao = page.getByTestId("cartao-de-formulario").filter({ hasText: FORM });
      await expect(cartao.getByText("1 envio", { exact: false })).toBeVisible();
      await foto(page, "lista-claro");
      await cartao.getByRole("link", { name: "Envios" }).click();
      const linha = page.getByRole("row").filter({ hasText: VISITANTE });
      await expect(linha).toContainText("Quero comprar");
      await expect(linha).toContainText("natal");
      await expect(linha).toContainText("Link público");
      await expect(linha).toContainText("Lead criado");
      await foto(page, "envios-claro");
      await linha.getByRole("link", { name: "Ver" }).click();
      await page.waitForURL(/\/app\/leads\//);
      await expect(page.getByText(VISITANTE).first()).toBeVisible();

      const execucoes = (await (await page.request.get(`${APP_URL}/api/v1/automation-rules/runs`)).json()) as { data?: unknown };
      const texto = JSON.stringify(execucoes);
      expect(texto).toContain(REGRA);
      expect(texto).not.toContain(REGRA_DO_OUTRO);

      // ── No site do cliente, noutra origem ──
      const noSite = await anonimo.newPage();
      await noSite.setViewportSize({ width: 1280, height: 900 });
      await noSite.goto(`${site.url}?utm_campaign=verao`);
      const quadro = noSite.frameLocator("iframe[title='Formulário']");
      await expect(quadro.locator("form.fp")).toBeVisible({ timeout: 15_000 });
      await expect.poll(() => noSite.locator("iframe").evaluate((e) => e.getBoundingClientRect().height)).toBeGreaterThan(300);
      await quadro.getByLabel("Nome").fill(VISITANTE);
      await quadro.getByLabel("E-mail").fill(`bia-${ts}@example.com`);
      await quadro.getByRole("textbox", { name: /Telefone/ }).fill(TELEFONE);
      await foto(noSite, "embed-no-site");
      await quadro.getByRole("button", { name: "Enviar" }).click();
      await expect(quadro.getByText("Recebemos seus dados.", { exact: false })).toBeVisible({ timeout: 15_000 });
      expect(await noSite.evaluate(() => JSON.stringify((window as unknown as { dataLayer?: unknown[] }).dataLayer))).toContain("estallo_formulario_enviado");

      // ── Com "Rastrear links WhatsApp": nada fixo; o clique abre o popup e depois a conversa ──
      await page.goto(`${APP_URL}/app/forms/${id}?aba=apos`);
      await page.locator("#form-whatsapp").click();
      await page.getByRole("button", { name: "Salvar", exact: true }).click();
      await expect(page.getByRole("dialog", { name: "Compartilhar formulário" })).toBeVisible({ timeout: 15_000 });
      await page.keyboard.press("Escape");
      await noSite.goto(site.url);
      await expect(noSite.locator("iframe")).toHaveCount(0, { timeout: 15_000 });
      await noSite.locator("#zap").click();
      const popup = noSite.getByRole("dialog", { name: "Formulário" }).frameLocator("iframe");
      await popup.getByLabel("Nome").fill(VISITANTE);
      await popup.getByLabel("E-mail").fill(`bia-${ts}@example.com`);
      await popup.getByRole("textbox", { name: /Telefone/ }).fill(TELEFONE);
      await foto(noSite, "popup-do-whatsapp");
      const conversa = anonimo.waitForEvent("page");
      await popup.getByRole("button", { name: "Enviar" }).click();
      // Aba bloqueada pelo navegador mostra o botão; qualquer dos dois caminhos chega à conversa.
      const botao = noSite.getByRole("link", { name: "Continuar para o WhatsApp" });
      const aba = await Promise.race([conversa, botao.waitFor({ timeout: 15_000 }).then(() => botao.click()).then(() => conversa)]);
      expect(aba.url()).toContain("wa.me/5511900000000");

      // ── Pausado ──
      await page.locator("#form-ativo").click();
      await page.getByRole("button", { name: "Salvar", exact: true }).click();
      await expect(page.getByText("Este formulário está pausado.", { exact: false })).toBeVisible({ timeout: 15_000 });
      await page.keyboard.press("Escape");
      await visita.goto(link);
      await expect(visita.getByText("Este formulário não está recebendo respostas.")).toBeVisible();

      // O resto do CRM segue proibido dentro de iframe.
      expect((await page.request.get(`${APP_URL}/login`)).headers()["x-frame-options"]).toBe("DENY");

      // ── Tema escuro e celular ──
      await page.emulateMedia({ colorScheme: "dark" });
      await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
      await foto(page, "apos-o-envio-escuro");
      await page.getByRole("tab", { name: /^Campos/ }).click();
      await foto(page, "campos-escuro");
      await page.setViewportSize({ width: 390, height: 844 });
      await foto(page, "campos-celular", true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
      await page.setViewportSize({ width: 1440, height: 1000 });

      // ── Apagar avisa quais automações param ──
      await page.goto(`${APP_URL}/app/forms`);
      await page.getByRole("button", { name: /^Inativos/ }).click();
      await page.getByRole("button", { name: `Apagar ${FORM}` }).click();
      const confirma = page.getByRole("alertdialog");
      await expect(confirma.getByText(REGRA)).toBeVisible();
      await foto(page, "apagar");
      await confirma.getByRole("button", { name: "Apagar formulário" }).click();
      await expect(page.getByRole("button", { name: `Apagar ${FORM}` })).toHaveCount(0);

      const hidratacao = errosDoConsole.filter((e) => /hydrat|did not match|Minified React error #4(18|23|25)/i.test(e));
      expect(hidratacao).toEqual([]);
    } finally {
      site.server.close();
      await anonimo?.close();
      // Limpeza pela API, com a sessão da tela: rerun fica verde e o limite do plano não enche.
      const formas = (await (await page.request.get(`${APP_URL}/api/v1/forms`)).json().catch(() => null)) as { data?: Array<{ id: string; name: string }> } | null;
      for (const f of formas?.data ?? []) if ([FORM, OUTRO].includes(f.name)) await page.request.delete(`${APP_URL}/api/v1/forms/${f.id}`, { headers: { origin: APP_URL } });
      const regras = (await (await page.request.get(`${APP_URL}/api/v1/automation-rules`)).json().catch(() => null)) as { data?: Array<{ id: string; name: string }> } | null;
      for (const r of regras?.data ?? []) if ([REGRA, REGRA_DO_OUTRO].includes(r.name)) await page.request.delete(`${APP_URL}/api/v1/automation-rules/${r.id}`, { headers: { origin: APP_URL } });
    }
  });
});
