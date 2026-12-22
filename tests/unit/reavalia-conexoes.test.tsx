import { act, render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

import { EVENTO_CONEXOES_MUDARAM, ReavaliaConexoes } from "@/components/app/ReavaliaConexoes";

beforeEach(() => refresh.mockClear());

describe("ReavaliaConexoes — o aviso de número desconectado some sozinho", () => {
  it("reconectar pela tela reavalia o layout na hora", () => {
    render(<ReavaliaConexoes />);
    act(() => void window.dispatchEvent(new Event(EVENTO_CONEXOES_MUDARAM)));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("não consulta nada por conta própria (sem polling nem foco da aba)", () => {
    vi.useFakeTimers();
    render(<ReavaliaConexoes />);
    act(() => {
      vi.advanceTimersByTime(300_000);
      document.dispatchEvent(new Event("visibilitychange"));
    });
    vi.useRealTimers();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("ao desmontar, deixa de ouvir o evento", () => {
    const { unmount } = render(<ReavaliaConexoes />);
    unmount();
    act(() => void window.dispatchEvent(new Event(EVENTO_CONEXOES_MUDARAM)));
    expect(refresh).not.toHaveBeenCalled();
  });
});
