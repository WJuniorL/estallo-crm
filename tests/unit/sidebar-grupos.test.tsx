/**
 * O menu principal (protótipo do dono): itens soltos, sem grupos, iguais no
 * trilho do computador e na gaveta do celular.
 *
 * A regra de quem-vê-o-quê é do registro e está coberta em
 * `navegacao-registry.test.ts`; aqui é a superfície.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import { Sidebar } from "@/components/shell/Sidebar";
import type { ActiveOrg, AuthUser } from "@/lib/auth/types";

const authRef: { user: Pick<AuthUser, "is_platform_admin">; activeOrg: ActiveOrg | null } = {
  user: { is_platform_admin: false },
  activeOrg: null,
};

vi.mock("@/hooks/auth/AuthProvider", () => ({
  useAuth: () => authRef,
  usePermission: () => false,
}));
const rota = { caminho: "/app/inbox" };
vi.mock("next/navigation", () => ({
  usePathname: () => rota.caminho,
}));
vi.mock("@/components/connections/ConnectionHealthDot", () => ({
  ConnectionHealthDot: () => null,
}));
// Os contadores leem pelo React Query; aqui não há provider, e o NÚMERO não é
// o objeto destes casos (mora em contador-de-casos/contador-da-fila.test.tsx).
// O dublê desenha um marcador vazio: o que se mede aqui é ONDE o Sidebar o põe.
vi.mock("@/components/shell/ContadorDeCasos", () => ({
  ContadorDeCasos: ({ compacto }: { compacto: boolean }) => (
    <span data-testid="marcador-casos" data-compacto={String(compacto)} />
  ),
}));
vi.mock("@/components/shell/ContadorDeTarefas", () => ({
  ContadorDeTarefas: ({ compacto }: { compacto: boolean }) => (
    <span data-testid="contador-tarefas" data-compacto={String(compacto)} />
  ),
}));
vi.mock("@/components/shell/ContadorDaFila", () => ({
  ContadorDaFila: ({ compacto }: { compacto: boolean }) => (
    <span data-testid="marcador-fila" data-compacto={String(compacto)} />
  ),
}));
// Busca a versão via react-query; sem QueryClientProvider ele lança, e o
// rodapé de versão não é o que estes testes examinam.
vi.mock("@/components/shell/VersionFooter", () => ({
  VersionFooter: () => null,
}));

function comoPapel(role: ActiveOrg["role"]) {
  authRef.user = { is_platform_admin: false };
  authRef.activeOrg = { orgId: "org-1", name: "Org", role };
}

afterEach(() => {
  cleanup();
  rota.caminho = "/app/inbox";
});

const itens = () => screen.getAllByRole("link").map((a) => a.getAttribute("href"));

describe("menu principal", () => {
  it("é a lista do protótipo, nesta ordem, sem título de grupo", () => {
    comoPapel("admin");
    render(<Sidebar />);
    expect(itens()).toEqual([
      "/app/inbox",
      "/app/contacts",
      "/app/kanban",
      "/app/tasks",
      "/app/automations",
      "/app/ai/agents",
      "/app/connections",
      "/app/campaigns",
      "/app/settings",
      "/app/dashboard",
    ]);
    expect(screen.queryAllByRole("heading")).toHaveLength(0);
  });

  it("o papel tira itens, e Configurações continua para todo membro", () => {
    comoPapel("viewer");
    render(<Sidebar />);
    expect(itens()).toEqual([
      "/app/inbox",
      "/app/contacts",
      "/app/kanban",
      "/app/tasks",
      "/app/settings",
    ]);
  });

  it("o contador da fila mora no item do Inbox", () => {
    comoPapel("admin");
    render(<Sidebar />);
    expect(screen.getByTestId("marcador-fila").closest("a")).toHaveAttribute("href", "/app/inbox");
  });

  it("o sinal de tarefa atrasada mora no item de Tarefas", () => {
    comoPapel("admin");
    render(<Sidebar />);
    expect(screen.getByTestId("contador-tarefas").closest("a")).toHaveAttribute("href", "/app/tasks");
  });

  it("todo item tem nome acessível mesmo com o trilho fechado", () => {
    comoPapel("admin");
    render(<Sidebar />);
    for (const nome of ["Inbox", "Funis", "Configurações", "Dashboard"]) {
      expect(screen.getByRole("link", { name: new RegExp(nome) })).toBeTruthy();
    }
  });

  it("marca a rota atual, e tela da central acende Configurações", () => {
    comoPapel("admin");
    render(<Sidebar />);
    const atual = () =>
      screen.getAllByRole("link").filter((a) => a.getAttribute("aria-current") === "page");
    expect(atual().map((a) => a.getAttribute("href"))).toEqual(["/app/inbox"]);
    cleanup();

    rota.caminho = "/app/ai/memory";
    render(<Sidebar />);
    expect(atual().map((a) => a.getAttribute("href"))).toEqual(["/app/settings"]);
    cleanup();

    // Subtela de um item do menu acende o item, não Configurações.
    rota.caminho = "/app/tasks/planos";
    render(<Sidebar />);
    expect(atual().map((a) => a.getAttribute("href"))).toEqual(["/app/tasks"]);
  });
});
