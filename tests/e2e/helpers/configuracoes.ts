import type { Page } from "@playwright/test";

/** Entra em Configurações pelo menu e abre uma aba, como quem usa o mouse. */
export async function abrirConfiguracoes(page: Page, aba: string): Promise<void> {
  await page
    .getByRole("navigation", { name: "Navegação principal" })
    .getByRole("link", { name: "Configurações", exact: true })
    .click();
  await page.waitForURL(/\/app\/settings(\?|$)/);
  // Tira o ponteiro do trilho: aberto, ele cobre as abas da esquerda.
  await page.mouse.move(800, 400);
  await page.getByRole("tab", { name: aba }).click();
}
