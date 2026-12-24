import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rota = vi.hoisted(() => ({ atual: "/app/inbox" }));
vi.mock("next/navigation", () => ({ usePathname: () => rota.atual }));
vi.mock("@/hooks/i18n/useT", () => ({ useT: () => (texto: string) => texto }));

import { ModalPlanoExpirado } from "@/components/cobranca/ModalPlanoExpirado";
import { EVENTO_PLANO_EXPIRADO } from "@/lib/cobranca/plano-expirado";

const aviso = () => screen.queryByRole("dialog", { name: "Seu plano está expirado" });

beforeEach(() => {
  rota.atual = "/app/inbox";
});
afterEach(cleanup);

describe("aviso de plano expirado", () => {
  it("abre ao entrar; fechado, não volta ao trocar de tela, só na escrita recusada", () => {
    const { rerender } = render(<ModalPlanoExpirado somenteLeitura />);
    expect(aviso()).not.toBeNull();
    fireEvent.keyDown(aviso()!, { key: "Escape" });
    expect(aviso()).toBeNull();
    rota.atual = "/app/kanban";
    rerender(<ModalPlanoExpirado somenteLeitura />);
    expect(aviso()).toBeNull();
    act(() => void window.dispatchEvent(new Event(EVENTO_PLANO_EXPIRADO)));
    expect(aviso()).not.toBeNull();
  });

  it("não abre com o plano em dia, na página de renovação nem em suporte", () => {
    render(<ModalPlanoExpirado somenteLeitura={false} />);
    expect(aviso()).toBeNull();
    cleanup();
    render(<ModalPlanoExpirado somenteLeitura emSuporte />);
    expect(aviso()).toBeNull();
    cleanup();
    rota.atual = "/app/settings/billing";
    render(<ModalPlanoExpirado somenteLeitura />);
    expect(aviso()).toBeNull();
  });
});
