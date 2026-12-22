/**
 * A TELA NOVA DE CONFIGURAÇÃO DO FUNIL, provada pela tela (migration 0761).
 *
 * O que só a tela responde: um funil por vez, quatro abas, rascunho que só vira
 * dado em «Salvar alterações» (e some em «Descartar»), arquivar etapa COM leads
 * pedindo o destino deles, e a regra do agente que copia o lead para outro funil.
 * O banco é conferido depois de cada gravação — a promessa é sobre o que ficou
 * gravado, não sobre o DOM que o clique acabou de escrever.
 *
 * Os funis são PRÓPRIOS desta spec (prefixo «Config E2E», apagados no afterAll):
 * o banco do e2e é compartilhado e a tela lista todos os funis da organização.
 *
 * Pré-requisitos: `pnpm e2e:env && pnpm e2e:build`, depois
 *   pnpm exec playwright test tests/e2e/config-do-funil.spec.ts
 */
import * as fs from "node:fs";
import * as path from "node:path";

import { createClient } from "@supabase/supabase-js";

import { carregarEnvLocal } from "../../scripts/lib/env-de-teste";
import { lerCreds, loginComoAdmin } from "./helpers/login-admin";
import { expect, test, type Page } from "./helpers/test";

const CREDS = JSON.parse(fs.readFileSync(path.join(process.cwd(), ".e2e-creds.json"), "utf8")) as {
  password: string;
  org_id: string;
  users: Record<string, { id: string; email: string }>;
};
const EVIDENCIA = path.join(process.cwd(), "evidence", "config-funil");
fs.mkdirSync(EVIDENCIA, { recursive: true });

const env = carregarEnvLocal();
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL!, env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const SUF = `${Date.now()}`.slice(-6);
const NOME = `Config E2E ${SUF}`;
const NOME_DESTINO = `Config E2E ${SUF} destino`;
let funil = "";
let destino = "";
const etapa: Record<string, string> = {};
const etapaDestino: Record<string, string> = {};

async function inserir(tabela: string, v: Record<string, unknown>): Promise<string> {
  const { data, error } = await db.from(tabela).insert(v).select("id").single();
  if (error) throw error;
  return (data as { id: string }).id;
}

test.beforeAll(async () => {
  const org = CREDS.org_id;
  funil = await inserir("crm_pipelines", { organization_id: org, name: NOME, slug: `config-e2e-${SUF}` });
  destino = await inserir("crm_pipelines", { organization_id: org, name: NOME_DESTINO, slug: `config-e2e-d-${SUF}` });
  const mk = async (p: string, alvo: Record<string, string>, k: string, name: string, pos: number, x: Record<string, unknown> = {}) => {
    alvo[k] = await inserir("crm_stages", { organization_id: org, pipeline_id: p, name, slug: k, position: pos * 1000, ...x });
  };
  await mk(funil, etapa, "novo", "Novo", 1);
  await mk(funil, etapa, "proposta", "Proposta", 2);
  await mk(funil, etapa, "ganho", "Fechado", 3, { is_won: true });
  await mk(funil, etapa, "perdido", "Perdido", 4, { is_lost: true });
  await mk(destino, etapaDestino, "entrada", "Entrada", 1);
  await mk(destino, etapaDestino, "ganho", "Pago", 2, { is_won: true });
  await mk(destino, etapaDestino, "perdido", "Cancelado", 3, { is_lost: true });
  const contato = await inserir("contacts", { organization_id: org, display_name: `Contato ${SUF}`, phone_number: `+55119${SUF}00` });
  for (let i = 1; i <= 3; i++) {
    await inserir("crm_leads", {
      organization_id: org, pipeline_id: funil, stage_id: etapa.proposta, contact_id: contato,
      title: `Lead ${SUF}-${i}`, position_in_stage: i * 1000,
    });
  }
});

test.afterAll(async () => {
  await db.from("crm_agent_stage_rules").delete().in("pipeline_id", [funil, destino]);
  const { data: leads } = await db.from("crm_leads").select("id").in("pipeline_id", [funil, destino]);
  const ids = (leads ?? []).map((l) => (l as { id: string }).id);
  if (ids.length) {
    await db.from("crm_lead_activities").delete().in("lead_id", ids);
    await db.from("crm_leads").delete().in("id", ids);
  }
  await db.from("crm_stages").delete().in("pipeline_id", [funil, destino]);
  await db.from("crm_pipelines").delete().in("id", [funil, destino]);
});

async function entrar(page: Page, quem: "admin" | "manager"): Promise<void> {
  // O administrador da organização tem verificação em duas etapas; o gerente não.
  if (quem === "admin") {
    await loginComoAdmin(page, lerCreds());
    return;
  }
  await page.goto("/login");
  await page.locator("#email").fill(CREDS.users[quem]!.email);
  await page.locator("#password").fill(CREDS.password);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page.waitForURL(/\/app/, { timeout: 60_000 });
}

const abrir = async (page: Page, id = funil) => {
  await page.goto(`/app/settings/tenant/pipelines?funil=${id}`);
  await expect(page.getByTestId("config-do-funil")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId(`etapa-${etapa.novo}`)).toBeVisible({ timeout: 30_000 });
};
const abrirEtapa = async (page: Page, id: string) => {
  await page.getByTestId(`etapa-${id}`).getByRole("button").first().click();
  await expect(page.getByTestId(`editor-${id}`)).toBeVisible();
};
const salvar = async (page: Page) => {
  await page.getByTestId("salvar-alteracoes").click();
  // «Salvando…» também deixa o botão desabilitado: o que prova a gravação é o texto voltar e as pendências sumirem.
  await expect(page.getByTestId("salvar-alteracoes")).toHaveText("Salvar alterações", { timeout: 30_000 });
  await expect(page.getByTestId("pendencias")).toHaveText("", { timeout: 30_000 });
  await expect(page.getByTestId("salvar-alteracoes")).toBeDisabled();
  await expect(page.getByTestId("erro-ao-salvar")).toHaveCount(0);
};
const foto = (page: Page, nome: string) => page.screenshot({ path: path.join(EVIDENCIA, `${nome}.png`), fullPage: true });

test("o rascunho só vira dado ao salvar; descartar volta ao salvo", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await entrar(page, "admin");
  await abrir(page);

  await expect(page.getByTestId("seletor-de-funil")).toContainText(NOME);
  for (const aba of ["etapas", "movimentacao", "ganho-perda", "campos"]) {
    await expect(page.getByTestId(`aba-${aba}`)).toBeVisible();
  }
  await expect(page.getByTestId("salvar-alteracoes")).toBeDisabled();
  await expect(page.getByTestId("descartar")).toBeDisabled();

  await abrirEtapa(page, etapa.novo!);
  const nome = page.getByTestId(`nome-${etapa.novo}`);
  await nome.fill("Entrada nova");
  await expect(page.getByTestId("pendencias")).toHaveText(/Alterações pendentes/);
  await expect(page.getByTestId("salvar-alteracoes")).toBeEnabled();
  // Nada foi gravado ainda.
  expect((await db.from("crm_stages").select("name").eq("id", etapa.novo).single()).data).toMatchObject({ name: "Novo" });

  await page.getByTestId("descartar").click();
  await expect(nome).toHaveValue("Novo");
  await expect(page.getByTestId("salvar-alteracoes")).toBeDisabled();

  await nome.fill("Entrada nova");
  await foto(page, "01-etapas-desktop-claro");
  await salvar(page);
  expect((await db.from("crm_stages").select("name").eq("id", etapa.novo).single()).data).toMatchObject({ name: "Entrada nova" });
});

test("arquivar etapa com leads pede o destino deles e grava tudo numa vez", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await entrar(page, "admin");
  await abrir(page);
  await abrirEtapa(page, etapa.proposta!);

  await page.getByTestId(`arquivar-${etapa.proposta}`).click();
  const dialogo = page.getByTestId("saida-da-etapa");
  await expect(dialogo).toBeVisible();
  await expect(dialogo).toContainText("3 leads");
  await expect(page.getByTestId("saida-arquivar")).toBeDisabled(); // sem destino, não arquiva
  await foto(page, "02-arquivar-etapa-com-leads");

  await dialogo.getByRole("combobox", { name: /funil/i }).first().click();
  await page.getByRole("option", { name: NOME_DESTINO }).click();
  await dialogo.getByRole("combobox", { name: /etapa/i }).first().click();
  await page.getByRole("option", { name: "Entrada" }).click();
  await page.getByTestId("saida-arquivar").click();

  // Rascunho: ainda nada mudou no banco.
  expect((await db.from("crm_stages").select("is_archived").eq("id", etapa.proposta).single()).data).toMatchObject({ is_archived: false });
  await salvar(page);

  expect((await db.from("crm_stages").select("is_archived").eq("id", etapa.proposta).single()).data).toMatchObject({ is_archived: true });
  const { count: restantes } = await db.from("crm_leads").select("id", { count: "exact", head: true }).eq("stage_id", etapa.proposta);
  const { count: movidos } = await db.from("crm_leads").select("id", { count: "exact", head: true }).eq("stage_id", etapaDestino.entrada).eq("pipeline_id", destino);
  expect({ restantes, movidos }).toEqual({ restantes: 0, movidos: 3 });
});

test("movimentação: «Copiar lead» para outro funil grava a regra", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await entrar(page, "admin");
  await abrir(page);
  await page.getByTestId("aba-movimentacao").click();
  await expect(page.getByTestId("regras-contador")).toContainText("0 de 7");

  await page.getByTestId("acao-qualified").click();
  await page.getByRole("option", { name: "Copiar lead" }).click();
  await page.locator("#regra-funil-qualified").click();
  await page.getByRole("option", { name: NOME_DESTINO }).click();
  await page.locator("#regra-etapa-qualified").click();
  await page.getByRole("option", { name: "Entrada" }).click();
  await expect(page.getByTestId("regras-contador")).toContainText("1 de 7");
  await foto(page, "03-movimentacao-copiar");
  await salvar(page);

  const { data } = await db.from("crm_agent_stage_rules").select("acao, dest_pipeline_id, dest_stage_id").eq("pipeline_id", funil).eq("momento", "qualified").single();
  expect(data).toEqual({ acao: "copy", dest_pipeline_id: destino, dest_stage_id: etapaDestino.entrada });
});

test("ganho e perda: o admin liga e desliga o motivo da perda, o gerente só consulta", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await entrar(page, "admin");
  await abrir(page);
  await page.getByTestId("aba-ganho-perda").click();
  const exigir = page.getByTestId("exigir-perda");
  await expect(exigir).toHaveAttribute("aria-checked", "true");
  await exigir.click();
  await foto(page, "04-ganho-perda");
  await salvar(page);
  const { data } = await db.from("crm_pipelines").select("settings").eq("id", funil).single();
  expect((data as { settings: { lost_reason_required?: boolean } }).settings.lost_reason_required).toBe(false);
});

test("o gerente abre a tela, mas vocabulário e motivos ficam só para consulta", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await entrar(page, "manager");
  await abrir(page);
  await page.getByTestId("aba-ganho-perda").click();
  await expect(page.getByTestId("somente-admin")).toBeVisible();
  await expect(page.getByTestId("vocabulario-ganho")).toBeDisabled();
  await expect(page.getByTestId("exigir-perda")).toBeDisabled();
});

for (const [tema, largura, altura, nome] of [
  ["light", 390, 844, "celular-claro"],
  ["dark", 1440, 900, "desktop-escuro"],
  ["dark", 390, 844, "celular-escuro"],
] as const) {
  test(`aparência ${nome}: sem rolagem lateral e abas legíveis`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.addInitScript((t) => localStorage.setItem("theme", t), tema);
    await page.setViewportSize({ width: largura, height: altura });
    await entrar(page, "admin");
    await abrir(page);
    await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), tema);
    const m = await page.evaluate(() => {
      const abas = [...document.querySelectorAll('[data-testid^="aba-"][role="tab"]')] as HTMLElement[];
      return {
        rolagemLateral: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        abas: abas.map((a) => ({ id: a.dataset.testid, w: Math.round(a.getBoundingClientRect().width), cor: getComputedStyle(a).color, fonte: getComputedStyle(a).fontFamily.slice(0, 30) })),
      };
    });
    fs.writeFileSync(path.join(EVIDENCIA, `medidas-${nome}.json`), JSON.stringify(m, null, 2));
    expect(m.rolagemLateral).toBeLessThanOrEqual(1);
    expect(m.abas.length).toBe(4);
    await foto(page, `05-${nome}`);
  });
}
