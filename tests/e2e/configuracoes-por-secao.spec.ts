/**
 * As páginas de Configurações organizadas por seção, pela tela:
 *
 *  - o índice troca de seção, o endereço guarda, e o digitado não se perde;
 *  - a chave "Criar card automaticamente no primeiro contato" grava por número;
 *  - a foto enviada toma o lugar das iniciais no menu da conta, e sai de novo;
 *  - o menu do usuário destaca a opção sob o mouse nos dois temas;
 *  - a lista de API Tokens não mostra as chaves internas dos agentes;
 *  - a tela de marca não existe mais;
 *  - toda página tem o caminho de volta e a mesma largura.
 *
 * Pré-requisito: `.e2e-creds.json` (scripts/seed-e2e-credentials.ts).
 */
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import * as path from "node:path";

import { createClient } from "@supabase/supabase-js";

import { CHAVE_DO_MODULO } from "../../lib/instalacao/modulos";
import { credenciaisSupabaseDeTeste } from "../../scripts/lib/env-de-teste";
import { lerCreds, loginComoAdmin } from "./helpers/login-admin";
import { expect, test, type Page } from "./helpers/test";

const EVIDENCIA = path.join(process.cwd(), "evidence", "configuracoes-por-secao");
mkdirSync(EVIDENCIA, { recursive: true });

const { url, serviceRole } = credenciaisSupabaseDeTeste();
const db = createClient(url, serviceRole, { auth: { persistSession: false } });

let creds = lerCreds() as ReturnType<typeof lerCreds> & { org_id: string };
const NUMERO = `Loja Centro ${Date.now().toString(36)}`;
const MODULO = CHAVE_DO_MODULO.banco_externo;
let canal = "";
let pessoa = "";
let moduloAntes: string | null | undefined;
const tokens: string[] = [];

test.describe.configure({ mode: "serial", timeout: 120_000 });

async function entrar(page: Page): Promise<void> {
  creds = { ...creds, ...(await loginComoAdmin(page, creds)) };
}

test.beforeAll(async () => {
  const { data, error } = await db
    .from("channel_sessions")
    .insert({
      organization_id: creds.org_id,
      waha_session_name: `cfg-${randomUUID()}`,
      display_name: NUMERO,
      status: "STOPPED",
      webhook_secret_encrypted: "\\x00",
    })
    .select("id")
    .single();
  if (error) throw error;
  canal = data.id;

  const dono = await db
    .from("user_organizations")
    .select("user_id")
    .eq("organization_id", creds.org_id)
    .eq("role", "admin")
    .limit(1)
    .single();
  if (dono.error) throw dono.error;
  pessoa = dono.data.user_id;

  // "Dados externos" é módulo da instalação, desligado por padrão: ligado só durante esta spec.
  const antes = await db.from("platform_config").select("valor").eq("chave", MODULO).maybeSingle();
  if (antes.error) throw antes.error;
  moduloAntes = antes.data?.valor;
  const ligar = await db.from("platform_config").upsert({ chave: MODULO, valor: "ligado" });
  if (ligar.error) throw ligar.error;

  for (const nome of ["Site da empresa", `agent-run:${randomUUID()}`]) {
    const { data: token, error: falha } = await db
      .from("api_tokens")
      .insert({
        organization_id: creds.org_id,
        created_by: dono.data.user_id,
        name: nome,
        prefix: `dsk_${randomUUID().slice(0, 8)}`,
        token_hash: `\\x${randomUUID().replaceAll("-", "")}`,
        scopes: ["contacts:read"],
      })
      .select("id")
      .single();
    if (falha) throw falha;
    tokens.push(token.id);
  }
});

test.afterAll(async () => {
  if (canal) await db.from("channel_sessions").delete().eq("id", canal);
  if (tokens.length) await db.from("api_tokens").delete().in("id", tokens);
  if (moduloAntes === undefined) await db.from("platform_config").delete().eq("chave", MODULO);
  else await db.from("platform_config").update({ valor: moduloAntes }).eq("chave", MODULO);
});

test("o índice abre uma seção por vez, o endereço guarda e o digitado continua lá", async ({ page }) => {
  await entrar(page);
  await page.goto("/app/settings/tenant");
  const indice = page.getByRole("navigation", { name: "Seções desta página" });
  await expect(page.getByRole("heading", { name: "Dados da empresa" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Região e moeda" })).toBeHidden();

  const nome = page.getByLabel("Nome de exibição");
  await nome.fill("Rascunho que não pode sumir");
  await indice.getByRole("button", { name: "Região e moeda" }).click();
  await expect(page).toHaveURL(/\?secao=regiao$/);
  await expect(page.getByRole("heading", { name: "Região e moeda" })).toBeVisible();
  await expect(nome).toBeHidden();
  await indice.getByRole("button", { name: "Dados da empresa" }).click();
  await expect(nome).toHaveValue("Rascunho que não pode sumir");

  // O endereço com a seção abre direto nela.
  await page.goto("/app/settings/tenant?secao=perigo");
  await expect(page.getByTestId("zona-de-perigo")).toBeVisible();
});

test("a chave do card automático grava por número e sobrevive ao recarregar", async ({ page }) => {
  await entrar(page);
  await page.goto("/app/settings/atendimento?secao=numeros");
  const grupo = page.getByRole("group", { name: NUMERO });
  const chave = grupo.getByTestId("card-automatico");
  await expect(chave, "todo número nasce criando card, como sempre foi").toBeChecked();

  await chave.click();
  await expect(page.getByText("Este número não cria mais card sozinho.")).toBeVisible();
  await page.reload();
  await expect(chave).not.toBeChecked();
  const { data } = await db.from("channel_sessions").select("metadata").eq("id", canal).single();
  expect(data?.metadata).toMatchObject({ criar_card_no_primeiro_contato: false });
});

test("a foto enviada substitui as iniciais e sai quando a pessoa remove", async ({ page }) => {
  await entrar(page);
  await page.goto("/app/settings/profile");
  await page
    .getByLabel("Escolher foto")
    .setInputFiles(path.join(process.cwd(), "public", "otis", "otis-cabeca.webp"));
  await expect(page.getByText("Foto atualizada.")).toBeVisible({ timeout: 30_000 });

  const noMenu = page.getByRole("button", { name: "Menu do usuário" }).locator("img");
  await expect(noMenu).toBeVisible();
  // Imagem que não carrega também é "visível": o tamanho real é a prova.
  await expect.poll(() => noMenu.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  await page.screenshot({ path: path.join(EVIDENCIA, "perfil-com-foto.png") });

  await page.getByRole("button", { name: "Remover foto" }).click();
  await expect(page.getByText("Foto removida.")).toBeVisible();
  await expect(noMenu).toHaveCount(0);
});

test("no menu do usuário a opção se destaca e o cursor é de clique, nos dois temas", async ({ page }) => {
  await entrar(page);
  const corDeFundo = (el: Element) => getComputedStyle(el).backgroundColor;
  for (const tema of ["light", "dark"]) {
    await page.evaluate((t) => localStorage.setItem("deskcomm-theme", t), tema);
    await page.goto("/app/settings/profile");
    await page.getByRole("button", { name: "Menu do usuário" }).click();
    const menu = page.getByRole("menu");
    const fundoDoMenu = await menu.evaluate(corDeFundo);
    for (const item of [
      menu.getByRole("menuitemradio", { name: "Ausente" }),
      menu.getByRole("menuitem", { name: "Sair" }),
    ]) {
      const parado = await item.evaluate(corDeFundo);
      await item.hover();
      await expect(item).toHaveCSS("cursor", "pointer");
      // Espera a transição: a cor final não é a de repouso nem a do próprio menu.
      await expect
        .poll(() => item.evaluate(corDeFundo), { message: `hover invisível no tema ${tema}` })
        .not.toBe(parado);
      await page.waitForTimeout(300);
      expect(await item.evaluate(corDeFundo)).not.toBe(fundoDoMenu);
    }
    await page.screenshot({ path: path.join(EVIDENCIA, `menu-do-usuario-${tema}.png`) });
    await page.keyboard.press("Escape");
  }
});

test("a lista de tokens não mostra as chaves internas dos agentes", async ({ page }) => {
  await entrar(page);
  await page.goto("/app/settings/api-tokens");
  await expect(page.getByText("Site da empresa").first()).toBeVisible();
  await expect(page.getByText(/agent-run/)).toHaveCount(0);
});

test("a tela de marca não existe mais", async ({ page }) => {
  await entrar(page);
  const resposta = await page.goto("/app/settings/marca");
  expect(resposta?.status()).toBe(404);
  await page.goto("/app/settings");
  await expect(page.locator('main a[href*="marca"]')).toHaveCount(0);
});

test("toda página de ajuste tem o caminho de volta e as mesmas margens", async ({ page }) => {
  await entrar(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  const paginas = [
    ["organizacao", "/app/settings/tenant"],
    ["plano", "/app/settings/billing"],
    ["equipe", "/app/team"],
    ["departamentos", "/app/team/departments"],
    ["convidar", "/app/team/invite"],
    ["permissoes", `/app/team/${pessoa}/permissions`],
    ["perfil", "/app/settings/profile"],
    ["seguranca", "/app/settings/security"],
    ["notificacoes", "/app/settings/notifications"],
    ["lgpd", "/app/lgpd/requests"],
    ["tokens", "/app/settings/api-tokens"],
    ["dados-externos", "/app/integracao-dados"],
    ["recursos", "/app/settings/recursos"],
    ["automacoes", "/app/settings/automacoes"],
    ["conversoes", "/app/settings/conversoes"],
    ["meta-ads", "/app/settings/meta-ads"],
  ] as const;
  for (const [nome, rota] of paginas) {
    await page.goto(rota);
    const titulo = page.getByRole("heading", { level: 1 });
    await expect(titulo).toBeVisible();
    await expect(page.locator("main [data-esqueleto]")).toHaveCount(0);
    await expect(
      page.getByRole("navigation", { name: "Caminho" }).getByRole("link", { name: "Configurações" }),
      `${nome} sem o caminho de volta`,
    ).toHaveAttribute("href", /^\/app\/settings(\?aba=\w+)?$/);
    // Tela larga pega largura máxima diferente; tela estreita pega margem interna a mais.
    const medir = () =>
      titulo.evaluate((h1) => {
        const r = h1.closest("header")!.parentElement!.getBoundingClientRect();
        return `${Math.round(r.left)}–${Math.round(r.right)}`;
      });
    // `poll`, e não uma leitura só: logo após o redimensionamento o CI já mediu, uma vez, a margem
    // de tela larga numa janela de 390px. Defeito de verdade não passa com o tempo.
    await expect.poll(medir, { message: `margens de ${nome} em 1440px` }).toBe("236–1276");
    await page.setViewportSize({ width: 390, height: 900 });
    await expect.poll(medir, { message: `margens de ${nome} em 390px` }).toBe("16–374");
    await page.setViewportSize({ width: 1440, height: 900 });
    // As demais já saem no retrato, nos dois temas e no celular.
    if (["departamentos", "convidar", "permissoes", "automacoes", "conversoes", "meta-ads"].includes(nome)) {
      await page.screenshot({ path: path.join(EVIDENCIA, `margens-${nome}.png`), fullPage: true });
    }
  }
  // Página filha: volta para a de cima e para a central.
  await page.goto("/app/team/invite");
  await page.getByRole("navigation", { name: "Caminho" }).getByRole("link", { name: "Equipe" }).click();
  await page.waitForURL("**/app/team");
  await page.getByRole("navigation", { name: "Caminho" }).getByRole("link", { name: "Configurações" }).click();
  await page.waitForURL(/\/app\/settings$/);
});

test("retrato das páginas nos dois temas e no celular", async ({ page }) => {
  await entrar(page);
  const paginas = [
    ["organizacao", "/app/settings/tenant"],
    ["atendimento", "/app/settings/atendimento?secao=numeros"],
    ["perfil", "/app/settings/profile"],
    ["tokens", "/app/settings/api-tokens"],
    ["recursos", "/app/settings/recursos"],
    ["plano", "/app/settings/billing"],
    ["equipe", "/app/team"],
    ["seguranca", "/app/settings/security"],
    ["notificacoes", "/app/settings/notifications"],
    ["lgpd", "/app/lgpd/requests"],
    ["dados-externos", "/app/integracao-dados"],
  ] as const;
  for (const [vista, largura, tema] of [
    ["claro", 1440, "light"],
    ["escuro", 1440, "dark"],
    ["celular", 390, "light"],
  ] as const) {
    await page.setViewportSize({ width: largura, height: 900 });
    await page.evaluate((t) => localStorage.setItem("deskcomm-theme", t), tema);
    for (const [nome, rota] of paginas) {
      await page.goto(rota);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.locator("main [data-esqueleto]")).toHaveCount(0);
      // Nada pode empurrar a página para o lado.
      const sobra = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(sobra, `${nome} no ${vista} rola para o lado`).toBeLessThanOrEqual(0);
      await page.screenshot({ path: path.join(EVIDENCIA, `${nome}-${vista}.png`), fullPage: true });
    }
  }
});
