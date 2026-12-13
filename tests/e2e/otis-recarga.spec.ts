/**
 * E2E [P0] — recarga de Otis Coins pela tela, com o dublê da Stripe.
 *
 * Saldo zerado → o gerente não compra (nem pela API) → o administrador escolhe o
 * pacote, paga no checkout do dublê, o aviso ASSINADO chega à rota real e o
 * saldo sobe uma vez só. Com a chave de teste, quem compra precisa administrar
 * também a plataforma (`recargaLiberada`), por isso o comprador é os dois.
 *
 * Self-contida: o que cria morre no `finally`; as chaves da instalação voltam.
 */
import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";

import { test, expect, type BrowserContext } from "./helpers/test";
import { criarPessoa, db, drenarAte, entrar, fotografarChaves, inserir, restaurarChaves, type FotoDasChaves } from "./helpers/cobranca";
import { portaDoDubleDaCobranca, subirProvedorDeCobranca, type ProvedorDeCobrancaFalso } from "./fixtures/provedor-de-cobranca";

const sufixo = randomUUID().slice(0, 8);
const EVIDENCIA = "evidence/otis";

async function saldoDe(org: string): Promise<number> {
  const r = await db.from("otis_saldos").select("franquia_coins, recarga_coins").eq("organization_id", org).single();
  if (r.error) throw r.error;
  return (r.data.franquia_coins as number) + (r.data.recarga_coins as number);
}

test("[P0] recarga de Otis Coins: só o administrador compra, e o pagamento credita uma vez", async ({ page, browser, request }) => {
  test.setTimeout(300_000);
  page.setDefaultTimeout(20_000);
  mkdirSync(EVIDENCIA, { recursive: true });
  const pessoas: string[] = [];
  let org: string | null = null;
  let plano: string | null = null;
  let ctxGerente: BrowserContext | null = null;
  let duble: ProvedorDeCobrancaFalso | null = null;
  const foto: FotoDasChaves = await fotografarChaves();

  try {
    duble = await subirProvedorDeCobranca({ porta: portaDoDubleDaCobranca() });
    const liga = await db.from("platform_config").upsert({ chave: "MODULO_COBRANCA", valor: "ligado", eh_segredo: false, semeado_do_env: false }, { onConflict: "chave" });
    if (liga.error) throw liga.error;

    org = await inserir("organizations", { slug: `otis-recarga-${sufixo}`, display_name: `Recarga ${sufixo}`, legal_name: "Recarga", onboarded_at: new Date().toISOString() });
    const admin = await criarPessoa("otis-admin", sufixo);
    const gerente = await criarPessoa("otis-gerente", sufixo);
    pessoas.push(admin.id, gerente.id);
    const vinculos = await db.from("user_organizations").insert(
      ([[admin.id, "admin"], [gerente.id, "manager"]] as const).map(([user_id, role]) => ({ organization_id: org, user_id, role, accepted_at: new Date().toISOString() })),
    );
    if (vinculos.error) throw vinculos.error;
    const pa = await db.from("platform_admins").insert({ user_id: admin.id, granted_by: admin.id, scope: "full", mfa_required: false, reason: "E2E recarga Otis" });
    if (pa.error) throw pa.error;
    plano = await inserir("cobranca_planos", { nome: `Otis E2E ${sufixo}`, preco_cents: 9900, intervalo: "mes", franquia_coins: 100 });
    // A assinatura concede a franquia por trigger; zerar depois é o cenário de quem gastou tudo.
    const assina = await db.from("cobranca_assinaturas").insert({ organization_id: org, plano_id: plano, estado: "ativa" });
    if (assina.error) throw assina.error;
    expect(await saldoDe(org)).toBe(100);
    const zera = await db.from("otis_saldos").update({ franquia_coins: 0 }).eq("organization_id", org);
    if (zera.error) throw zera.error;

    // O dono conecta a Stripe pela tela: é o que registra o webhook no dublê.
    await entrar(page, admin.email);
    await page.goto("/admin/cobranca");
    await page.getByRole("tab", { name: "Conexão" }).click();
    await page.getByLabel("Provedor").selectOption("stripe");
    await page.getByLabel("Chave secreta").fill(`rk_test_${randomBytes(16).toString("hex")}`);
    await page.getByRole("button", { name: "Testar e conectar" }).click();
    await expect(page.getByText("MODO DE TESTE").first()).toBeVisible();

    ctxGerente = await browser.newContext();
    const pg = await ctxGerente.newPage();
    await entrar(pg, gerente.email);
    await pg.goto("/app/ai/usage");
    await expect(pg.getByText("Saldo de Otis Coins")).toBeVisible();
    await expect(pg.getByRole("button", { name: /Otis Coins ·/ })).toHaveCount(0);
    const recusa = await pg.request.post("/api/v1/otis/recarga/checkout", {
      data: { pacote: "coins_2500" },
      headers: { origin: new URL(pg.url()).origin },
    });
    expect(recusa.status()).toBe(403);

    await page.goto("/app/ai/usage#recarga");
    await expect(page.getByText("Pagamento em modo de teste: nenhuma cobrança real é feita.")).toBeVisible();
    const otisTriste = page.locator('[role="alert"] img[src="/otis/otis-cabeca-triste.webp"]');
    const otisComCoin = page.locator('#recarga img[src="/otis/otis-tronco-otiscoins.webp"]');
    const rostoNoComputador = page.locator('[data-botao-otis="flutuante"] [data-expressao]');
    const rostoNoCelular = page.locator('[data-botao-otis="aba"] [data-expressao]');
    for (const arte of [otisTriste, otisComCoin]) {
      await expect(arte).toBeVisible();
      await expect.poll(() => arte.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    }
    await expect(rostoNoComputador).toHaveAttribute("data-expressao", "triste");
    const camadaTriste = rostoNoComputador.locator('img[src="/otis/otis-cabeca-triste.webp"]');
    await expect(camadaTriste).toHaveCSS("opacity", "1");
    await expect(camadaTriste).toHaveCSS("transition-property", "none");
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await expect(camadaTriste).toHaveCSS("transition-property", "opacity");
    await expect(camadaTriste).toHaveCSS("transition-duration", "0.2s");
    const opacidadesNoMeio = await rostoNoComputador.evaluate((rosto) => {
      const imagens = [...rosto.querySelectorAll("img")];
      // A troca em um documento aberto pode ser medida sem depender da navegação do checkout.
      rosto.dataset.expressao = "neutra";
      const animacoes = rosto.getAnimations({ subtree: true });
      for (const animacao of animacoes) {
        animacao.pause();
        animacao.currentTime = 100;
      }
      const opacidades = imagens.map((img) => Number(getComputedStyle(img).opacity));
      rosto.dataset.expressao = "triste";
      for (const animacao of animacoes) animacao.cancel();
      return opacidades;
    });
    expect(opacidadesNoMeio).toHaveLength(2);
    for (const opacidade of opacidadesNoMeio) {
      expect(opacidade).toBeGreaterThan(0);
      expect(opacidade).toBeLessThan(1);
    }
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(camadaTriste).toHaveCSS("opacity", "1");
    await page.screenshot({ path: `${EVIDENCIA}/e2e-recarga-pacotes.png` });
    const viewport = page.viewportSize()!;
    await page.setViewportSize({ width: 360, height: 800 });
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(rostoNoCelular).toBeVisible();
    await expect(rostoNoCelular).toHaveAttribute("data-expressao", "triste");
    for (const arte of [otisTriste, otisComCoin]) {
      await expect(arte).toBeVisible();
      const { x, width } = (await arte.boundingBox())!;
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x + width).toBeLessThanOrEqual(360);
    }
    await page.screenshot({ path: `${EVIDENCIA}/e2e-recarga-artes-celular.png` });
    await page.emulateMedia({ colorScheme: "light" });
    await page.setViewportSize(viewport);
    await page.getByRole("button", { name: /2\.500 Otis Coins/ }).click();
    await page.waitForURL((url) => url.origin === duble!.base && url.pathname.startsWith("/checkout/"));
    expect(await saldoDe(org), "abrir o checkout não credita").toBe(0);
    await page.getByRole("button", { name: "Pagar com cartão de teste" }).click();
    await page.waitForURL(/\/app\/ai\/usage\?recarga=paga/);
    await drenarAte(request, "crédito da recarga", async () => (await saldoDe(org!)) === 2500);
    await page.reload();
    await expect(page.getByText("2.500", { exact: true })).toBeVisible();
    await expect(otisTriste).toHaveCount(0);
    await expect(rostoNoComputador).toHaveAttribute("data-expressao", "neutra");
    await expect(camadaTriste).toHaveCSS("opacity", "0");
    await page.screenshot({ path: `${EVIDENCIA}/e2e-recarga-creditada.png` });
    const entradas = await db.from("otis_movimentos").select("coins").eq("organization_id", org).eq("tipo", "recarga");
    expect(entradas.data).toEqual([{ coins: 2500 }]);

    await page.goto(`/admin/tenants/${org}`);
    await page.getByText("Recargas de Otis Coins", { exact: true }).click();
    await page.getByRole("button", { name: "Estornar", exact: true }).click();
    await page.getByRole("button", { name: "Confirmar estorno", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: "Estorno confirmado." })).toBeVisible();
    expect(await saldoDe(org)).toBe(0);
    const estornos = await db.from("otis_movimentos").select("coins").eq("organization_id", org).eq("tipo", "estorno");
    expect(estornos.data).toEqual([{ coins: -2500 }]);
    expect(duble.chamadas.filter((chamada) => chamada.caminho === "/v1/refunds")).toHaveLength(1);
    await page.screenshot({ path: `${EVIDENCIA}/e2e-estorno-confirmado.png` });
    expect(duble.falhas).toEqual([]);
  } finally {
    await ctxGerente?.close();
    await duble?.fechar();
    await restaurarChaves(foto);
    if (pessoas.length) await db.from("platform_admins").delete().in("user_id", pessoas);
    if (org) await db.from("organizations").delete().eq("id", org);
    if (plano) await db.from("cobranca_planos").delete().eq("id", plano);
    for (const id of pessoas) await db.auth.admin.deleteUser(id);
  }
});
