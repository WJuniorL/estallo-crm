/**
 * As páginas de Configurações organizadas por seção, pela tela:
 *
 *  - o índice troca de seção, o endereço guarda, e o digitado não se perde;
 *  - a chave "Criar card automaticamente no primeiro contato" grava por número;
 *  - a foto enviada toma o lugar das iniciais no menu da conta, e sai de novo;
 *  - o menu do usuário destaca a opção sob o mouse nos dois temas;
 *  - a lista de API Tokens não mostra as chaves internas dos agentes;
 *  - a tela de marca não existe mais;
 *  - toda página tem o caminho de volta e a mesma largura, nas cinco abas;
 *  - com a barra de rolagem à mostra, página curta e comprida têm a mesma margem;
 *  - quem abre a verificação em duas etapas por vontade própria consegue desistir.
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
import { chromium, expect, test, type Page } from "./helpers/test";

const EVIDENCIA = path.join(process.cwd(), "evidence", "configuracoes-por-secao");
mkdirSync(EVIDENCIA, { recursive: true });

const { url, serviceRole } = credenciaisSupabaseDeTeste();
const db = createClient(url, serviceRole, { auth: { persistSession: false } });

let creds = lerCreds() as ReturnType<typeof lerCreds> & { org_id: string };
const NUMERO = `Loja Centro ${Date.now().toString(36)}`;
// Módulos da instalação, desligados por padrão: ligados só durante esta spec.
const MODULOS = [
  CHAVE_DO_MODULO.banco_externo,
  CHAVE_DO_MODULO.crm_b2b,
  CHAVE_DO_MODULO.fluxos_atendimento,
  CHAVE_DO_MODULO.propostas,
];
let canal = "";
let pessoa = "";
let modulosAntes: { chave: string; valor: string | null }[] = [];
const tokens: string[] = [];

test.describe.configure({ mode: "serial", timeout: 150_000 });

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

  const antes = await db.from("platform_config").select("chave, valor").in("chave", MODULOS);
  if (antes.error) throw antes.error;
  modulosAntes = antes.data;
  const ligar = await db
    .from("platform_config")
    .upsert(MODULOS.map((chave) => ({ chave, valor: "ligado" })));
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
  await db.from("platform_config").delete().in("chave", MODULOS);
  if (modulosAntes.length) await db.from("platform_config").insert(modulosAntes);
});

test("o índice abre uma seção por vez, o endereço guarda e o digitado continua lá", async ({
  page,
}) => {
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
  await expect
    .poll(() => noMenu.evaluate((i: HTMLImageElement) => i.naturalWidth))
    .toBeGreaterThan(0);
  await page.screenshot({ path: path.join(EVIDENCIA, "perfil-com-foto.png") });

  await page.getByRole("button", { name: "Remover foto" }).click();
  await expect(page.getByText("Foto removida.")).toBeVisible();
  await expect(noMenu).toHaveCount(0);
});

test("no menu do usuário a opção se destaca e o cursor é de clique, nos dois temas", async ({
  page,
}) => {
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

type Pagina = readonly [nome: string, rota: string, larga?: "larga"];

/** O caminho de volta e as margens, em tela larga e no celular. */
async function conferirMargens(
  page: Page,
  paginas: readonly Pagina[],
  retratos: readonly string[],
) {
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const [nome, rota, larga] of paginas) {
    await page.goto(rota);
    const titulo = page.getByRole("heading", { level: 1 });
    await expect(titulo, nome).toBeVisible();
    await expect(page.locator("main [data-esqueleto]")).toHaveCount(0);
    await expect(
      page
        .getByRole("navigation", { name: "Caminho" })
        .getByRole("link", { name: "Configurações" }),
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
    await expect
      .poll(medir, { message: `margens de ${nome} em 1440px` })
      .toBe(larga ? "96–1416" : "231–1271");
    if (retratos.includes(nome)) {
      await page.screenshot({ path: path.join(EVIDENCIA, `margens-${nome}.png`), fullPage: true });
    }
    await page.setViewportSize({ width: 390, height: 900 });
    await expect.poll(medir, { message: `margens de ${nome} em 390px` }).toBe("16–374");
    const sobra = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(sobra, `${nome} no celular rola para o lado`).toBeLessThanOrEqual(0);
    await page.setViewportSize({ width: 1440, height: 900 });
  }
}

test("toda página de ajuste tem o caminho de volta e as mesmas margens", async ({ page }) => {
  await entrar(page);
  await conferirMargens(
    page,
    [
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
    ],
    // As demais já saem no retrato, nos dois temas e no celular.
    ["departamentos", "convidar", "permissoes", "automacoes", "conversoes"],
  );
  // Página filha: volta para a de cima e para a central.
  await page.goto("/app/team/invite");
  await page
    .getByRole("navigation", { name: "Caminho" })
    .getByRole("link", { name: "Equipe" })
    .click();
  await page.waitForURL("**/app/team");
  await page
    .getByRole("navigation", { name: "Caminho" })
    .getByRole("link", { name: "Configurações" })
    .click();
  await page.waitForURL(/\/app\/settings$/);
});

// As telas do menu principal (Funis, Campanhas, Tarefas…) também aparecem na central, mas não são
// filhas dela: não têm caminho de volta.
const ABAS: Record<string, readonly Pagina[]> = {
  CRM: [
    ["prospeccao", "/app/prospecting", "larga"],
    ["chamadas", "/app/calls"],
    ["empresas", "/app/companies"],
    ["pessoas", "/app/people"],
    ["importacoes", "/app/imports"],
    ["planos-de-tarefa", "/app/tasks/planos"],
    ["respostas-rapidas", "/app/templates"],
    ["campos", "/app/crm/campos"],
    ["tags", "/app/crm/tags"],
    ["produtos", "/app/products"],
    ["propostas", "/app/settings/tenant/proposals"],
    ["modelos-de-proposta", "/app/settings/tenant/proposals/modelos"],
  ],
  "Inteligência Artificial": [
    ["roteadores", "/app/ai/routers"],
    ["fluxos", "/app/ai/atendimento"],
    ["uso-de-ia", "/app/ai/usage", "larga"],
    ["conhecimento", "/app/ai/knowledge/sources"],
    ["memoria", "/app/ai/memory"],
    ["skills", "/app/ai/skills"],
    ["sugestoes", "/app/ai/proposals"],
    ["casos", "/app/ai/cases", "larga"],
    ["alertas", "/app/ai/inbox"],
    ["aviso-no-whatsapp", "/app/ai/cases/avisos"],
    ["execucoes", "/app/ai/runs"],
    ["roteamento", "/app/ai/runs?tab=roteamento"],
  ],
  "Canais e Central de dados": [
    ["webhooks", "/app/webhooks"],
    ["desempenho", "/app/metrics", "larga"],
    ["nps", "/app/analise/nps"],
    ["anuncios", "/app/ads/meta"],
    ["anuncios-conexao", "/app/ads/meta?aba=conexao"],
    ["atividades", "/app/activities", "larga"],
    ["evolucao", "/app/ai/evolution", "larga"],
    ["auditoria", "/app/audit", "larga"],
  ],
};
const RETRATOS = [
  "campos",
  "propostas",
  "produtos",
  "prospeccao",
  "roteadores",
  "uso-de-ia",
  "webhooks",
  "nps",
];

for (const [aba, paginas] of Object.entries(ABAS)) {
  test(`caminho de volta e margens na aba ${aba}`, async ({ page }) => {
    await entrar(page);
    await conferirMargens(page, paginas, RETRATOS);
  });
}

test("com a barra de rolagem à mostra, página curta e comprida se alinham", async ({ page }) => {
  await entrar(page);
  // O Playwright esconde a barra, e sem ela o desvio não existe.
  const navegador = await chromium.launch({ ignoreDefaultArgs: ["--hide-scrollbars"] });
  try {
    const contexto = await navegador.newContext({
      baseURL: new URL(page.url()).origin,
      storageState: await page.context().storageState(),
      viewport: { width: 1440, height: 900 },
    });
    const visivel = await contexto.newPage();
    const medir = async (rota: string) => {
      await visivel.goto(rota);
      const titulo = visivel.getByRole("heading", { level: 1 });
      await expect(titulo).toBeVisible();
      return {
        esquerda: await titulo.evaluate((h1) => h1.getBoundingClientRect().left),
        barra: await visivel.evaluate(() => document.documentElement.scrollHeight > innerHeight),
      };
    };
    const curta = await medir("/app/crm/tags");
    const comprida = await medir("/app/settings/security");
    expect([curta.barra, comprida.barra], "uma sem barra e a outra com").toEqual([false, true]);
    expect(comprida.esquerda).toBe(curta.esquerda);

    // Abrir um diálogo não pode empurrar a página.
    await visivel.goto("/app/crm/tags");
    await visivel.getByTestId("nova-tag").click();
    await expect(visivel.getByRole("dialog")).toBeVisible();
    const comDialogo = await visivel
      .locator("h1")
      .evaluate((h1) => h1.getBoundingClientRect().left);
    expect(comDialogo).toBe(curta.esquerda);
  } finally {
    await navegador.close();
  }
});

test("em Equipe › Atendimento o botão do horário não invade o texto ao lado", async ({ page }) => {
  await entrar(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/app/team?aba=atendimento");
  const botao = page.getByRole("button", { name: /^Editar horário de/ }).first();
  await expect(botao).toBeVisible();
  const estouro = await botao.evaluate((b) => b.scrollWidth - b.clientWidth);
  expect(estouro).toBeLessThanOrEqual(0);
  await page.screenshot({ path: path.join(EVIDENCIA, "equipe-atendimento-horario.png") });
});

test("quem abre a verificação em duas etapas consegue desistir", async ({ page }) => {
  // O admin do teste já tem o segundo fator; o atendente, não.
  await page.goto("/login");
  await page.getByLabel(/e-?mail/i).fill(creds.users.agent!.email);
  await page.locator('input[type="password"]').first().fill(creds.password);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page.waitForURL(/\/app/);
  await page.goto("/app/settings/security");
  const modal = page.getByRole("dialog");
  const abrir = () => page.getByRole("button", { name: "Ativar", exact: true }).click();

  await abrir();
  await modal.getByRole("button", { name: "Cancelar" }).click();
  await expect(modal).toHaveCount(0);

  // No passo do QR code, e duas vezes: a tentativa largada não trava a seguinte.
  for (const sair of ["fechar", "esc"]) {
    await abrir();
    await modal.getByRole("button", { name: "Iniciar configuração" }).click();
    await expect(modal.getByAltText("QR code para configurar autenticador")).toBeVisible();
    if (sair === "fechar") {
      await page.screenshot({ path: path.join(EVIDENCIA, "duas-etapas-cancelar.png") });
      await modal.getByRole("button", { name: "Fechar" }).click();
    } else await page.keyboard.press("Escape");
    await expect(modal).toHaveCount(0);
  }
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

test("Meta Ads é uma página só: desempenho e conexão em abas", async ({ page }) => {
  await entrar(page);
  await page.goto("/app/settings/meta-ads");
  await page.waitForURL("**/app/ads/meta?aba=conexao");
  await expect(page.getByRole("tab", { name: "Conexão" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByText("O token precisa da permissão ads_read")).toBeVisible();
  await page.screenshot({ path: path.join(EVIDENCIA, "meta-ads-conexao.png"), fullPage: true });

  await page.getByRole("tab", { name: "Desempenho" }).click();
  await expect(page.getByText("Nenhuma conta de anúncios conectada.")).toBeVisible();
  await page.screenshot({ path: path.join(EVIDENCIA, "meta-ads-desempenho.png"), fullPage: true });

  // O botão leva à outra aba, mesmo depois de já ter passado por ela.
  await page.getByRole("link", { name: "Conectar conta de anúncios" }).click();
  await expect(page.getByRole("tab", { name: "Conexão" })).toHaveAttribute("aria-selected", "true");

  // Na central, um atalho só para Meta Ads e nenhum para a loja.
  await page.goto("/app/settings?aba=dados");
  await expect(page.locator('main a[href^="/app/ads/meta"]')).toHaveCount(1);
  await page.screenshot({ path: path.join(EVIDENCIA, "central-dados-sem-duplicata.png"), fullPage: true });
  await page.goto("/app/settings?aba=canais");
  await expect(page.locator('main a[href="/app/webhooks"]')).toHaveCount(1);
  await expect(page.locator("body")).not.toContainText(/nuvemshop/i);
  await page.screenshot({ path: path.join(EVIDENCIA, "central-canais-sem-loja.png"), fullPage: true });
});
