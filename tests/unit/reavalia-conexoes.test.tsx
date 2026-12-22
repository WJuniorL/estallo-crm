import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

import { EVENTO_CONEXOES_MUDARAM, ReavaliaConexoes } from "@/components/app/ReavaliaConexoes";

beforeEach(() => {
  vi.useFakeTimers();
  refresh.mockClear();
});
afterEach(() => vi.useRealTimers());

describe("ReavaliaConexoes — o aviso de número desconectado some sozinho", () => {
  it("com conexão caída, re-renderiza o layout a cada 30 s", () => {
    render(<ReavaliaConexoes ativa />);
    act(() => void vi.advanceTimersByTime(30_000));
    expect(refresh).toHaveBeenCalledTimes(1);
    act(() => void vi.advanceTimersByTime(60_000));
    expect(refresh).toHaveBeenCalledTimes(3);
  });

  it("sem conexão caída, não consulta nada", () => {
    render(<ReavaliaConexoes ativa={false} />);
    act(() => void vi.advanceTimersByTime(120_000));
    expect(refresh).not.toHaveBeenCalled();
  });

  it("reconectar pela tela reavalia na hora, mesmo sem queda anterior", () => {
    render(<ReavaliaConexoes ativa={false} />);
    act(() => void window.dispatchEvent(new Event(EVENTO_CONEXOES_MUDARAM)));
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
