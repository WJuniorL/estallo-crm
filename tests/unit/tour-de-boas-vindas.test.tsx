/** O tour do teste grátis: abre uma vez, leva às telas, grava que foi visto e reabre pelo menu. */
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ push: vi.fn(), concluir: vi.fn(async () => {}), papel: "admin" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: h.push }), usePathname: () => "/app" }));
vi.mock("@/app/actions/shell/concluirTour", () => ({ concluirTour: h.concluir }));
vi.mock("@/hooks/auth/AuthProvider", () => {
  const user = { id: "u", is_platform_admin: false, support: null };
  return { useAuth: () => ({ user, activeOrg: { orgId: "o", role: h.papel } }) };
});

import { TourDeBoasVindas } from "@/components/tour/TourDeBoasVindas";
import { DICIONARIO } from "@/lib/i18n/dicionario";
import { NAV_DESTINATIONS } from "@/lib/navigation/registry";
import { EVENTO_ABRIR_TOUR, PASSOS_DO_TOUR } from "@/lib/tour/passos";

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);
const clicar = (nome: string) => userEvent.click(screen.getByRole("button", { name: nome }));

describe("TourDeBoasVindas", () => {
  it("fora do teste grátis não abre sozinho, mas abre pelo menu", () => {
    render(<TourDeBoasVindas abrirAoEntrar={false} />);
    expect(screen.queryByRole("dialog")).toBeNull();
    act(() => void window.dispatchEvent(new Event(EVENTO_ABRIR_TOUR)));
    expect(screen.getByRole("dialog", { name: "Boas-vindas ao seu CRM" })).toBeTruthy();
  });

  it("⭐ percorre as telas até o fim e grava que foi visto", async () => {
    render(<TourDeBoasVindas abrirAoEntrar />);
    await clicar("Começar o tour");
    expect(h.push).toHaveBeenLastCalledWith("/app/connections");
    while (screen.queryByRole("button", { name: "Próximo" })) await clicar("Próximo");
    const visitadas = h.push.mock.calls.map((c) => c[0]);
    expect(visitadas).toEqual(PASSOS_DO_TOUR.flatMap((p) => p.href ?? []));
    expect(h.concluir).not.toHaveBeenCalled();
    await clicar("Conectar meu WhatsApp");
    expect(h.concluir).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("pular também conta como visto", async () => {
    render(<TourDeBoasVindas abrirAoEntrar />);
    await clicar("Agora não");
    expect(h.concluir).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("todo passo aponta para tela do registro e fala espanhol", () => {
    const telas = new Set(NAV_DESTINATIONS.map((d) => d.href));
    for (const p of PASSOS_DO_TOUR) {
      if (p.href) expect(telas.has(p.href), p.href).toBe(true);
      expect(DICIONARIO[p.titulo]?.es, p.titulo).toBeTruthy();
      expect(DICIONARIO[p.texto]?.es, p.texto).toBeTruthy();
    }
  });
});
