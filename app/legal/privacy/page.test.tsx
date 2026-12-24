import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PROVEDOR_PADRAO } from "@/lib/ai/modelo-da-plataforma";
import { IMPERSONATE_TTL_SECONDS } from "@/lib/impersonate/cookie";
import type { Operador } from "@/lib/legal/operador";
import {
  RETENCAO_AUDITORIA_DIAS_PADRAO,
  RETENCAO_CAPTACAO_DIAS_PADRAO,
  RETENCAO_MIDIA_DIAS_PADRAO,
  RETENCAO_PROSPECCAO_DIAS_PADRAO,
  RETENCAO_TELEMETRIA_DE_IA_DIAS_PADRAO,
} from "@/lib/retencao/politica";

const h = vi.hoisted(() => ({ operador: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: null } }) },
  }),
}));
vi.mock("@/lib/i18n/idiomaAnonimo", () => ({ idiomaDoVisitante: async () => "pt-BR" }));
vi.mock("@/lib/legal/operador", () => ({ resolverOperador: async () => h.operador }));

import PrivacyPage from "./page";

const SEM_DADOS: Operador = { sistema: "Sistema X", dpoEmail: null, empresa: null };
const COM_DADOS: Operador = {
  sistema: "Sistema X",
  dpoEmail: "dpo@plataforma.test",
  empresa: {
    nome: "Clínica Sol Ltda.",
    cnpj: "11.222.333/0001-81",
    dpoEmail: "dpo@clinica.test",
    politicaPropria: "https://clinica.test/privacidade",
  },
};

async function abrir(operador: Operador) {
  h.operador = operador;
  const { container } = render(await PrivacyPage());
  return { container, texto: container.textContent ?? "" };
}

beforeEach(() => {
  h.operador = SEM_DADOS;
});

describe("/legal/privacy", () => {
  it("separa os papéis e não herda o texto do produto instalado pelo cliente", async () => {
    const { texto } = await abrir(SEM_DADOS);
    expect(texto).toContain("a empresa é a controladora");
    expect(texto).toContain("A Estallo é a operadora");
    expect(texto).toContain("a Estallo é a controladora.");
    expect(texto).toContain("24 de dezembro de 2026");
    expect(texto).not.toMatch(/quem instalou|esta instalação|autores do software|\{\w+\}|\[/i);
  });

  it("sem empresa e sem encarregado, o contato é o suporte e nada fica pela metade", async () => {
    const { container, texto } = await abrir(SEM_DADOS);
    expect(texto).not.toContain("Encarregado de dados");
    expect(texto).not.toContain("Na conta em que você está agora");
    expect(container.querySelector('#contato a[href^="mailto:suporte@"]')).not.toBeNull();
  });

  it("com empresa, mostra a controladora e o link da política dela, sem sair da página", async () => {
    const { container, texto } = await abrir(COM_DADOS);
    expect(texto).toContain("Clínica Sol Ltda. (CNPJ 11.222.333/0001-81)");
    const primeira = container.querySelector("#responsaveis");
    expect(primeira?.querySelector('a[href="https://clinica.test/privacidade"]')).not.toBeNull();
    expect(primeira?.querySelector('a[href="mailto:dpo@clinica.test"]')).not.toBeNull();
    // O encarregado da Estallo não se confunde com o da empresa.
    expect(container.querySelector('#contato a[href="mailto:dpo@plataforma.test"]')).not.toBeNull();
    expect(container.querySelector('#contato a[href="mailto:dpo@clinica.test"]')).toBeNull();
  });

  it("o índice leva a todas as seções, na ordem", async () => {
    const { container } = await abrir(SEM_DADOS);
    const links = Array.from(container.querySelectorAll("nav a"));
    const titulos = Array.from(container.querySelectorAll("section")).map((s) => [
      `#${s.id}`,
      s.querySelector("h2")?.textContent,
    ]);
    expect(titulos).toHaveLength(13);
    expect(links.map((a) => [a.getAttribute("href"), a.textContent])).toEqual(titulos);
  });

  // Se um destes mudar, a frase da política (e a data dela) muda junto.
  it("os prazos e o provedor escritos são os do código", async () => {
    const { texto } = await abrir(SEM_DADOS);
    expect([
      RETENCAO_MIDIA_DIAS_PADRAO,
      RETENCAO_CAPTACAO_DIAS_PADRAO,
      RETENCAO_PROSPECCAO_DIAS_PADRAO,
    ]).toEqual([365, 365, 365]);
    expect(RETENCAO_AUDITORIA_DIAS_PADRAO).toBe(5 * 365);
    expect(texto).toContain(`${RETENCAO_TELEMETRIA_DE_IA_DIAS_PADRAO} dias`);
    expect(IMPERSONATE_TTL_SECONDS).toBe(3600);
    expect(PROVEDOR_PADRAO).toBe("openai");
    expect(texto).toContain("OpenAI:");
  });
});

describe("/legal/privacy — seção dos dados do Google", () => {
  // O Google recusou a verificação do app porque a política padrão explicava a
  // LGPD e não dizia nada sobre os dados da conta Google. Cada trecho abaixo é
  // uma exigência da política de dados de usuário dos serviços de API do Google.
  it("declara o que é lido, para quê, que não se vende nem treina modelo, e como desfazer", async () => {
    const { container, texto } = await abrir(SEM_DADOS);

    expect(container.querySelector("#dados-do-google")).not.toBeNull();
    expect(texto).toContain("9. Dados do Google (Google Ads)");
    // Estallo: o produto não usa o Google Meet — a política não o declara.
    expect(texto).not.toContain("Google Meet:");
    expect(texto).toContain("Google Ads:");
    expect(texto).toContain("não são vendidos");
    expect(texto).toContain("não são usados para publicidade");
    expect(texto).toContain("não são usados para treinar modelos de inteligência artificial");
    expect(texto).toContain("Política de Dados de Usuário dos Serviços de API do Google");
    expect(texto).toContain("requisitos de Uso Limitado");
    expect(texto).toContain("não pede mais acesso à Google Agenda");

    const revogar = container.querySelector('a[href="https://myaccount.google.com/permissions"]');
    expect(revogar).not.toBeNull();
  });
});
