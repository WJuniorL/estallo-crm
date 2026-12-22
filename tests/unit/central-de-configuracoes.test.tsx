/**
 * A central de Configurações: tudo o que não mora no menu, em abas e cartões,
 * com busca. Papel, módulo e capacidade decidem o que aparece.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { CentralDeConfiguracoes } from "@/components/shell/CentralDeConfiguracoes";
import type { Role } from "@/lib/auth/types";
import { DICIONARIO } from "@/lib/i18n/dicionario";
import type { ModuloOpcional } from "@/lib/instalacao/modulos";
import { CENTRAL, NAV_CATALOG, type NavMetadata } from "@/lib/navigation/catalogo";
import type { CapacidadeDaOrganizacao } from "@/lib/organizacao/capacidades";

const rota = { aba: null as string | null, replace: vi.fn() };

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: rota.replace }),
  useSearchParams: () => new URLSearchParams(rota.aba ? { aba: rota.aba } : {}),
}));
vi.mock("@/components/shell/VersionFooter", () => ({ VersionFooter: () => null }));
vi.mock("@/components/shell/ContadorDeCasos", () => ({
  ContadorDeCasos: () => <span data-testid="contador-de-casos" />,
}));

afterEach(() => {
  cleanup();
  rota.aba = null;
  rota.replace.mockReset();
});

function abrir(
  aba: string,
  {
    role = "admin",
    modulos = [],
    capacidades = [],
  }: {
    role?: Role;
    modulos?: ModuloOpcional[];
    capacidades?: CapacidadeDaOrganizacao[];
  } = {},
) {
  rota.aba = aba;
  return render(
    <CentralDeConfiguracoes
      isPlatformAdmin={false}
      role={role}
      modulosLigados={modulos}
      capacidadesLigadas={capacidades}
    />,
  );
}

const porta = (href: string) => document.querySelector(`a[href="${href}"]`);

describe("central de Configurações", () => {
  it("todo destino do catálogo mora no menu ou em um cartão daqui", () => {
    const nosCartoes = CENTRAL.flatMap((a) => a.cartoes.flatMap((c) => c.hrefs));
    const semLugar = (NAV_CATALOG as readonly NavMetadata[])
      .filter((d) => !d.sidebar && !nosCartoes.includes(d.href))
      .map((d) => d.href);
    expect(semLugar).toEqual([]);
  });

  it("nenhum cartão aponta para tela que não está no catálogo, nem repete tela", () => {
    const nosCartoes = CENTRAL.flatMap((a) => a.cartoes.flatMap((c) => c.hrefs));
    const catalogo = NAV_CATALOG.map((d) => d.href as string);
    expect(nosCartoes.filter((h) => !catalogo.includes(h))).toEqual([]);
    expect(nosCartoes.filter((h, i) => nosCartoes.indexOf(h) !== i)).toEqual([]);
  });

  it("abre na aba pedida pela URL, com nome e explicação em cada linha", () => {
    abrir("ia");
    expect(screen.getByRole("tab", { name: "Inteligência Artificial" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(porta("/app/ai/knowledge/sources")?.textContent).toMatch(/consulta antes de responder/i);
    expect(porta("/app/settings/profile")).toBeNull();
    expect(screen.getByTestId("contador-de-casos")).toBeTruthy();
  });

  it("trocar de aba é na hora: não vai ao servidor, só atualiza a URL", () => {
    // A página é `force-dynamic`; com `router.replace` o clique parecia morto até a resposta chegar.
    const url = vi.spyOn(window.history, "replaceState");
    abrir("ia");
    const outra = screen.getByRole("tab", { name: "Geral" });
    expect(outra).toHaveAttribute("aria-selected", "false");

    fireEvent.mouseDown(outra, { button: 0 });

    expect(screen.getByRole("tab", { name: "Geral" })).toHaveAttribute("aria-selected", "true");
    expect(url).toHaveBeenCalledWith(null, "", expect.stringMatching(/^\/app\/settings\?aba=/));
    expect(rota.replace).not.toHaveBeenCalled();
    url.mockRestore();
  });

  it("não mostra o que o papel não vê, e some com a aba vazia", () => {
    abrir("geral", { role: "viewer" });
    expect(porta("/app/settings/profile")).not.toBeNull();
    expect(porta("/app/settings/api-tokens")).toBeNull();
    expect(porta("/app/lgpd/requests")).toBeNull();
    // Canais é todo de gerente para cima.
    expect(screen.queryByRole("tab", { name: "Canais" })).toBeNull();
  });

  it("módulo e capacidade desligados não têm porta; ligados, têm", () => {
    abrir("crm");
    expect(porta("/app/companies")).toBeNull();
    expect(porta("/app/proposals")).toBeNull();
    cleanup();
    abrir("crm", { modulos: ["crm_b2b"], capacidades: ["propostas"] });
    expect(porta("/app/companies")).not.toBeNull();
    expect(porta("/app/proposals")).not.toBeNull();
  });

  it("a busca atravessa as abas, sem exigir acento, e avisa quando não acha", () => {
    abrir("geral");
    const busca = screen.getByRole("searchbox", { name: "Buscar configurações" });
    fireEvent.change(busca, { target: { value: "memoria" } });
    expect(porta("/app/ai/memory")).not.toBeNull();
    expect(porta("/app/settings/profile")).toBeNull();

    fireEvent.change(busca, { target: { value: "zzz" } });
    expect(screen.getByRole("status").textContent).toMatch(/Nenhuma configuração encontrada/);
    fireEvent.keyDown(busca, { key: "Escape" });
    expect(porta("/app/settings/profile")).not.toBeNull();
  });

  it("“/” leva o foco à busca", () => {
    abrir("geral");
    fireEvent.keyDown(document.body, { key: "/" });
    expect(screen.getByRole("searchbox")).toHaveFocus();
  });

  it("todo texto da central tem espanhol", () => {
    const textos = CENTRAL.flatMap((a) => [a.label, ...a.cartoes.map((c) => c.titulo)]).concat(
      NAV_CATALOG.flatMap((d) => [d.label, d.description]),
    );
    expect([...new Set(textos)].filter((texto) => !DICIONARIO[texto]?.es)).toEqual([]);
  });
});
