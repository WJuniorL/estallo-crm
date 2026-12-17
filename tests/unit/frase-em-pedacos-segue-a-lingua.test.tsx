/**
 * FRASE MONTADA EM PEDAÇOS: A ORDEM VEM DO DICIONÁRIO.
 *
 * ─── O defeito que estes casos prendem ──────────────────────────────
 *
 * "há N dias" era `t("há")` + número + unidade. Em português e em espanhol
 *    o marcador vem antes ("hace 3 días"); em inglês vem depois ("3 days ago"),
 *    e nenhuma tradução de `t("há")` sozinho conserta a ordem. Virou uma chave
 *    com lacuna, `há {tempo}`, e cada língua põe a lacuna onde precisa.
 *
 * O que NÃO pode mudar: o português sai byte a byte igual a antes, e o espanhol
 * também (`hace` já vinha antes do número).
 *
 *     pnpm vitest run tests/unit/frase-em-pedacos-segue-a-lingua.test.tsx
 */
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { SuspendedBanner } from "@/components/admin/tenants/SuspendedBanner";
import { DICIONARIO } from "@/lib/i18n/dicionario";
import { IdiomaProvider } from "@/lib/i18n/IdiomaProvider";
import type { Idioma } from "@/lib/i18n/idiomas";

afterEach(cleanup);

function faixaDeSuspensao(idioma: Idioma, diasAtras: number): string {
  // Meio-dia a mais, para o `Math.floor` dos dias não depender do relógio do teste.
  const em = new Date(Date.now() - (diasAtras + 0.5) * 24 * 60 * 60 * 1000).toISOString();
  const { container } = render(
    <IdiomaProvider locale={idioma}>
      <SuspendedBanner suspendedAt={em} reason="motivo" />
    </IdiomaProvider>,
  );
  return container.textContent ?? "";
}

describe("'há' + duração é uma chave com lacuna", () => {
  it("o dicionário tem a chave com lacuna, e não o 'há' solto", () => {
    expect(DICIONARIO["há {tempo}"]?.es).toBe("hace {tempo}");
    expect(DICIONARIO["há"]).toBeUndefined();
  });

  it("em português, a faixa de suspensão sai como antes", () => {
    expect(faixaDeSuspensao("pt-BR", 3)).toContain("há 3 dias");
    expect(faixaDeSuspensao("pt-BR", 14)).toContain("há 2 semanas");
  });

  it("em espanhol, o marcador continua antes do número", () => {
    expect(faixaDeSuspensao("es", 3)).toContain("hace 3 días");
  });
});
