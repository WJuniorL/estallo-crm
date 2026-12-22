import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ContadorDeTarefas } from "@/components/shell/ContadorDeTarefas";

const get = vi.fn();
vi.mock("@/lib/api/client", () => ({ apiClient: { get: (...a: unknown[]) => get(...a) } }));
vi.mock("@/hooks/auth/AuthProvider", () => ({
  useAuth: () => ({ activeOrg: { orgId: "org-1" } }),
}));

function montar(compacto: boolean) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ContadorDeTarefas compacto={compacto} />
    </QueryClientProvider>,
  );
}
afterEach(() => {
  cleanup();
  get.mockReset();
});

describe("ContadorDeTarefas — sinal de tarefa atrasada no menu", () => {
  it("com atrasadas, mostra o número com rótulo acessível", async () => {
    get.mockResolvedValue({ data: { atrasadas: 3 } });
    montar(false);
    const sinal = await screen.findByTestId("contador-de-tarefas");
    expect(sinal).toHaveAttribute("aria-label", "3 tarefas atrasadas");
    expect(sinal).toHaveTextContent("3");
    expect(get).toHaveBeenCalledWith("/api/v1/tasks/atrasadas");
  });

  it("no formato compacto vira ponto, sem número, e o rótulo no singular", async () => {
    get.mockResolvedValue({ data: { atrasadas: 1 } });
    montar(true);
    const sinal = await screen.findByTestId("contador-de-tarefas");
    expect(sinal).toHaveAttribute("aria-label", "1 tarefa atrasada");
    expect(sinal).toBeEmptyDOMElement();
  });

  it("zero não desenha nada", async () => {
    get.mockResolvedValue({ data: { atrasadas: 0 } });
    montar(false);
    await waitFor(() => expect(get).toHaveBeenCalled());
    expect(screen.queryByTestId("contador-de-tarefas")).not.toBeInTheDocument();
  });
});
