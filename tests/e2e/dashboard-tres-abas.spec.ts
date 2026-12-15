import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";

import { createClient } from "@supabase/supabase-js";

import { credenciaisSupabaseDeTeste } from "../../scripts/lib/env-de-teste";
import { expect, type Page, test } from "./helpers/test";

/**
 * O dashboard em três abas, pela tela: organização recém-criada, vazia; depois com
 * negócios e uma conversa que passa por IA → equipe → resposta → encerramento.
 *
 * Nenhuma linha de `atendimento_episodios` é escrita aqui: quem grava são os
 * gatilhos da migration 0746, com as mesmas escritas que o motor e a equipe fazem.
 */
const credenciais = credenciaisSupabaseDeTeste();
const db = createClient(credenciais.url, credenciais.serviceRole, {
  auth: { persistSession: false },
});
const EVIDENCIA = "evidence/dashboard-tres-abas";
const SENHA = `Local-${randomUUID()}!`;

async function inserir(tabela: string, valores: Record<string, unknown>): Promise<string> {
  const { data, error } = await db.from(tabela).insert(valores).select("id").single();
  if (error) throw error;
  return data.id as string;
}
async function atualizar(tabela: string, id: string, valores: Record<string, unknown>) {
  const { error } = await db.from(tabela).update(valores).eq("id", id);
  if (error) throw error;
}
const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms));
const agora = () => new Date().toISOString();

async function pessoa(org: string, nome: string, papel: "manager" | "agent") {
  const email = `dash-${randomUUID()}@invariant.test`;
  const { data, error } = await db.auth.admin.createUser({
    email,
    password: SENHA,
    email_confirm: true,
    user_metadata: { full_name: nome },
  });
  if (error) throw error;
  const vinculo = await db
    .from("user_organizations")
    .insert({ organization_id: org, user_id: data.user.id, role: papel, accepted_at: agora() });
  if (vinculo.error) throw vinculo.error;
  return { id: data.user.id, email };
}

async function entrar(page: Page, email: string) {
  await page.goto("/login");
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(SENHA);
  await page.locator('button[type="submit"]').first().click();
  await page.waitForURL(/\/app/, { timeout: 30_000 });
}

const indicador = (page: Page, nome: string) =>
  page.locator("button.metric").filter({ has: page.locator(".metric-label", { hasText: nome }) });
const valor = (page: Page, nome: string) => indicador(page, nome).locator(".metric-full");

async function baixar(page: Page, acao: () => Promise<void>): Promise<string> {
  const [arquivo] = await Promise.all([page.waitForEvent("download"), acao()]);
  return readFileSync(await arquivo.path(), "utf8");
}

test("três abas: vazio, números reais, filtros, janelas, exportação, teclado e celular", async ({
  browser,
}) => {
  test.setTimeout(240_000);
  mkdirSync(EVIDENCIA, { recursive: true });
  const org = await inserir("organizations", {
    display_name: "Dashboard local",
    legal_name: "Dashboard local",
    slug: `dash-${randomUUID()}`,
    onboarded_at: agora(),
  });
  const gestora = await pessoa(org, "Ana Gestora", "manager");
  const atendente = await pessoa(org, "Bruno Atendente", "agent");
  const contexto = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    acceptDownloads: true,
  });
  const page = await contexto.newPage();
  try {
    await test.step("organização vazia não inventa número", async () => {
      await entrar(page, gestora.email);
      await page.goto("/app/dashboard");
      await expect(valor(page, "Taxa de ganho")).toHaveText("Sem base", { timeout: 30_000 });
      await expect(valor(page, "Novos leads")).toHaveText("0");
      await expect(page.getByText("Histórico insuficiente para comparar")).toBeVisible();
      await page.screenshot({ path: `${EVIDENCIA}/01-vazio.png`, fullPage: true });
    });

    const funis = await Promise.all(
      ["Comercial", "Parcerias"].map((name, i) =>
        inserir("crm_pipelines", {
          organization_id: org,
          name,
          slug: `f${i}-${randomUUID().slice(0, 6)}`,
          position: i + 1,
        }),
      ),
    );
    const etapa = (funil: string, name: string, position: number, extra = {}) =>
      inserir("crm_stages", {
        organization_id: org,
        pipeline_id: funil,
        name,
        slug: `s${position}-${randomUUID().slice(0, 6)}`,
        position,
        ...extra,
      });
    const entrada = await etapa(funis[0]!, "Entrada", 1);
    const ganho = await etapa(funis[0]!, "Ganho", 2, { is_won: true });
    const perdido = await etapa(funis[0]!, "Perdido", 3, { is_lost: true });
    const parceria = await etapa(funis[1]!, "Conversa inicial", 1);
    const negocio = (
      title: string,
      funil: string,
      stage_id: string,
      value_cents: number,
      dono: string | null,
    ) =>
      inserir("crm_leads", {
        organization_id: org,
        pipeline_id: funil,
        stage_id,
        title,
        value_cents,
        currency: "BRL",
        source: "Site",
        ...(dono ? { owner_kind: "user", owner_user_id: dono } : {}),
      });
    const [vendido, desistiu] = await Promise.all([
      negocio("Vendido", funis[0]!, entrada, 150_000, atendente.id),
      negocio("=Desistiu", funis[0]!, entrada, 50_000, atendente.id),
      negocio("Em parceria", funis[1]!, parceria, 70_000, null),
    ]);
    await atualizar("crm_leads", vendido!, { stage_id: ganho, status: "won", closed_at: agora() });
    await atualizar("crm_leads", desistiu!, {
      stage_id: perdido,
      status: "lost",
      closed_at: agora(),
      lost_reason: "price",
    });

    const agente = await inserir("ai_agents", {
      organization_id: org,
      name: "Lia",
      system_prompt: "x",
    });
    const sessao = await inserir("channel_sessions", {
      organization_id: org,
      waha_session_name: `dash-${randomUUID()}`,
      status: "WORKING",
      webhook_secret_encrypted: "\\x00",
    });
    const contato = await inserir("contacts", {
      organization_id: org,
      display_name: "Cliente Transferido",
    });
    const conversa = await inserir("conversations", {
      organization_id: org,
      contact_id: contato,
      channel_session_id: sessao,
      channel: "whatsapp",
      status: "open",
    });
    const mensagem = (sent_via: string, extra = {}) =>
      inserir("messages", {
        organization_id: org,
        contact_id: contato,
        conversation_id: conversa,
        channel_session_id: sessao,
        direction: "outbound",
        type: "text",
        status: "sent",
        sent_via,
        body: "Olá",
        sent_at: agora(),
        ...extra,
      });
    await atualizar("conversations", conversa, { last_inbound_at: agora() });
    const debito = await db.from("llm_calls").insert({
      organization_id: org,
      contact_id: contato,
      agent_id: agente,
      purpose: "agent_turn",
      provider: "openai",
      model: "x",
      coins: 7,
    });
    if (debito.error) throw debito.error;
    await mensagem("ai");
    await pausa(50);
    await inserir("passagens_de_atendimento", {
      organization_id: org,
      contact_id: contato,
      conversation_id: conversa,
      motor: "engine",
      origem: "pedido_explicito",
      motivo_codigo: "requested_human",
      body: "x",
    });
    await atualizar("conversations", conversa, {
      bot_silenced_until: new Date(Date.now() + 86_400_000).toISOString(),
      last_handoff_at: agora(),
    });

    await test.step("Visão geral: indicadores, carteira, perda e lista por trás do número", async () => {
      await page.reload();
      await expect(valor(page, "Valor vendido")).toHaveText(/R\$\s*1\.500,00/);
      await expect(valor(page, "Novos leads")).toHaveText("3");
      await expect(valor(page, "Taxa de ganho")).toHaveText("50,0%");
      await expect(page.locator(".portfolio-value")).toHaveText(/R\$\s*700,00/);
      await page.screenshot({ path: `${EVIDENCIA}/02-visao-geral.png`, fullPage: true });

      await page.locator(".loss-list button", { hasText: "Preço" }).click();
      const janela = page.getByRole("dialog");
      await expect(janela.getByText("=Desistiu")).toBeVisible();
      const csv = await baixar(page, () =>
        janela.getByRole("button", { name: "Exportar lista" }).click(),
      );
      // O nome veio de fora: a planilha não pode executá-lo como fórmula.
      expect(csv).toContain(`"'=Desistiu"`);
      await janela.getByRole("row", { name: /Desistiu/ }).press("Enter");
      await expect(
        page.getByRole("link", { name: "Abrir a oportunidade no funil" }),
      ).toHaveAttribute("href", `/app/leads/${desistiu}`);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
    });

    await test.step("filtro com busca pelo teclado, e limpar", async () => {
      await page.getByRole("button", { name: "Todos os funis" }).click();
      await page.getByRole("combobox").fill("parcer");
      await page.keyboard.press("Enter");
      await expect(valor(page, "Novos leads")).toHaveText("1");
      await expect(valor(page, "Valor vendido")).toHaveText(/R\$\s*0,00/);
      await page.getByRole("button", { name: "Limpar", exact: true }).click();
      await expect(valor(page, "Novos leads")).toHaveText("3");
    });

    await test.step("período fica na URL, e data futura é recusada", async () => {
      await page.getByRole("button", { name: "Últimos 30 dias" }).click();
      await page.getByRole("option", { name: "Período personalizado" }).click();
      await page.getByLabel("Data final").fill("2999-01-01");
      await page.getByRole("button", { name: "Aplicar período" }).click();
      await expect(page.locator(".modal [role=alert]")).toContainText("sem datas futuras");
      await page.keyboard.press("Escape");
      await page.getByRole("button", { name: "Últimos 30 dias" }).click();
      await page.getByRole("option", { name: "Últimos 7 dias" }).click();
      await expect(page).toHaveURL(/aba=geral&periodo=7d/);
    });

    await test.step("Inteligência artificial: conversa, transferência e créditos", async () => {
      await page.getByRole("tab", { name: "Visão geral" }).press("ArrowRight");
      await expect(page).toHaveURL(/aba=ia&periodo=7d/);
      await expect(valor(page, "Conversas com IA")).toHaveText("1");
      await expect(valor(page, "Transferidas à equipe")).toHaveText("1");
      await expect(valor(page, "Créditos utilizados")).toHaveText("7");
      await expect(page.locator(".attention").getByText("Cliente Transferido")).toBeVisible();
      await page.screenshot({
        path: `${EVIDENCIA}/03-inteligencia-artificial.png`,
        fullPage: true,
      });
      const csv = await baixar(page, () =>
        page.getByRole("button", { name: "Exportar resumo do dashboard" }).click(),
      );
      expect(csv).toContain(`"Créditos utilizados";"7"`);
    });

    await test.step("Atendimento: a conversa espera na fila; depois, respondida e encerrada", async () => {
      await page.getByRole("tab", { name: "Atendimento" }).click();
      await expect(valor(page, "Entradas no atendimento")).toHaveText("1");
      await expect(page.locator(".portfolio-value")).toHaveText("1");
      await page.getByLabel("Buscar na fila").fill("ninguém com esse nome");
      await expect(page.getByText("Nenhuma conversa neste recorte")).toBeVisible();
      await page.getByLabel("Buscar na fila").fill("transferido");
      await expect(page.locator(".attention").getByText("Cliente Transferido")).toBeVisible();
      await page.screenshot({ path: `${EVIDENCIA}/04-atendimento-na-fila.png`, fullPage: true });

      await atualizar("conversations", conversa, { assigned_to_user_id: atendente.id });
      await mensagem("user", { sent_by_user_id: atendente.id });
      await page.reload();
      await expect(page).toHaveURL(/aba=atendimento&periodo=7d/);
      await expect(page.locator(".portfolio-value")).toHaveText("0");
      await expect(
        page.locator(".snapshot-alert", { hasText: "Em atendimento agora" }),
      ).toContainText("1");

      await atualizar("conversations", conversa, { status: "closed", service_closed_at: agora() });
      await page.reload();
      await expect(valor(page, "Atendimentos encerrados")).toHaveText("1");
      const linha = page.getByRole("row", { name: /Bruno Atendente/ });
      await expect(linha.locator("td").nth(2)).toHaveText("1");
      await page.getByRole("button", { name: "Como os indicadores são calculados" }).click();
      await expect(page.getByRole("dialog")).toContainText("registro de atendimentos");
      await page.screenshot({ path: `${EVIDENCIA}/05-criterios.png` });
      await page.keyboard.press("Escape");
    });

    await test.step("celular e tema escuro: nada passa da largura da tela", async () => {
      await page.evaluate(() => localStorage.setItem("deskcomm-theme", "dark"));
      await page.setViewportSize({ width: 360, height: 780 });
      for (const aba of ["geral", "ia", "atendimento"]) {
        await page.goto(`/app/dashboard?aba=${aba}`);
        await expect(page.locator("button.metric").first()).toBeVisible();
        const sobra = await page.evaluate(() => {
          const tela = document.querySelector(".dash3-tela")!;
          return [
            tela.scrollWidth - tela.clientWidth,
            document.documentElement.scrollWidth - innerWidth,
          ];
        });
        expect(sobra, aba).toEqual([0, 0]);
        await page.screenshot({ path: `${EVIDENCIA}/06-celular-${aba}.png`, fullPage: true });
      }
    });

    await test.step("atendente: sem a aba de IA, e a API recusa", async () => {
      const outro = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
      const dele = await outro.newPage();
      await entrar(dele, atendente.email);
      await dele.goto("/app/dashboard?aba=ia");
      await expect(dele.getByRole("tab")).toHaveCount(2);
      await expect(dele.getByRole("tab", { name: "Visão geral" })).toHaveAttribute(
        "aria-selected",
        "true",
      );
      await expect(valor(dele, "Novos leads")).toBeVisible();
      const hoje = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
      for (const rota of ["ia?", "creditos?", "conversas?tipo=transferidas&"]) {
        const r = await outro.request.get(`/api/v1/dashboard/${rota}de=${hoje}&ate=${hoje}`);
        expect(r.status(), rota).toBe(403);
      }
      await outro.close();
    });
  } finally {
    await contexto.close();
    await db.from("organizations").delete().eq("id", org);
    for (const p of [gestora, atendente]) await db.auth.admin.deleteUser(p.id);
  }
});
