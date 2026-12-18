import type { Locator } from "@playwright/test";

/**
 * Substitutos de `selectOption` / `locator("option")` para o seletor com busca
 * (`components/ui/combobox.tsx`). A opção carrega o valor em `data-value`, então
 * a prova continua sendo "escolhi ESTE valor", e não "cliquei num texto".
 */
const opcoes = (gatilho: Locator) => gatilho.page().getByRole("listbox").getByRole("option");

export async function escolherPorValor(gatilho: Locator, valor: string): Promise<void> {
  await gatilho.click();
  await opcoes(gatilho).and(gatilho.page().locator(`[data-value="${valor}"]`)).click();
}

export async function escolherPorIndice(gatilho: Locator, indice: number): Promise<void> {
  await gatilho.click();
  await opcoes(gatilho).nth(indice).click();
}

/** Abre, lê os rótulos e fecha com Escape — sem escolher nada. */
export async function rotulosDoSeletor(gatilho: Locator): Promise<string[]> {
  await gatilho.click();
  const rotulos = await opcoes(gatilho).allInnerTexts();
  await gatilho.page().keyboard.press("Escape");
  return rotulos.map((r) => r.trim());
}
