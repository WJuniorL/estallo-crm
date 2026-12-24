import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { DIAS_DE_TOLERANCIA_DO_PLANO } from "@/lib/cobranca/acesso-da-assinatura";
import type { Operador } from "@/lib/legal/operador";

const h = vi.hoisted(() => ({ operador: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: null } }) },
  }),
}));
vi.mock("@/lib/i18n/idiomaAnonimo", () => ({ idiomaDoVisitante: async () => "pt-BR" }));
vi.mock("@/lib/legal/operador", () => ({ resolverOperador: async () => h.operador }));

import TermsPage from "./page";

async function abrir(empresa: Operador["empresa"]) {
  h.operador = { sistema: "Sistema X", dpoEmail: null, empresa } satisfies Operador;
  const { container } = render(await TermsPage());
  return { container, texto: container.textContent ?? "" };
}

describe("/legal/terms", () => {
  it("sem empresa, é o contrato inteiro da Estallo, sem herança nem lacuna", async () => {
    const { container, texto } = await abrir(null);
    expect(texto).toContain("O Sistema X é um serviço por assinatura da Estallo, CNPJ");
    expect(texto).not.toContain("A empresa contratante da conta");
    expect(texto).not.toMatch(/quem instalou|esta instalação|autores do software|\{\w+\}|\[/i);
    expect(container.querySelector('#contato a[href^="mailto:suporte@"]')).not.toBeNull();
    expect(container.querySelectorAll("nav a")).toHaveLength(
      container.querySelectorAll("section").length,
    );
  });

  it("com empresa, nomeia a contratante da conta", async () => {
    const { texto } = await abrir({
      nome: "Clínica Sol Ltda.",
      cnpj: null,
      dpoEmail: null,
      politicaPropria: null,
    });
    expect(texto).toContain(
      "A empresa contratante da conta em que você está agora é Clínica Sol Ltda.",
    );
  });

  // Se a tolerância mudar no código, a frase (e a data do documento) muda junto.
  it("a tolerância escrita é a que o código aplica", async () => {
    const { texto } = await abrir(null);
    expect(DIAS_DE_TOLERANCIA_DO_PLANO).toBe(5);
    expect(texto).toContain("cinco dias corridos");
  });
});
