import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { SegmentedControl } from "./segmented-control";

const opcoes = [
  { value: "quadro", label: "Quadro", testId: "visao-quadro" },
  { value: "lista", label: "Lista", testId: "visao-lista" },
  { value: "mapa", label: "Mapa", disabled: true },
] as const;

describe("SegmentedControl", () => {
  it("marca só a opção escolhida com aria-pressed e agrupa com nome acessível", () => {
    render(<SegmentedControl options={opcoes} value="lista" onValueChange={() => {}} ariaLabel="Visão" />);
    expect(screen.getByRole("group", { name: "Visão" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Lista" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Quadro" }).getAttribute("aria-pressed")).toBe("false");
  });

  it("chama onValueChange com o valor clicado, e não com opção desabilitada", () => {
    const trocar = vi.fn();
    render(<SegmentedControl options={opcoes} value="lista" onValueChange={trocar} ariaLabel="Visão" />);
    fireEvent.click(screen.getByTestId("visao-quadro"));
    fireEvent.click(screen.getByRole("button", { name: "Mapa" }));
    expect(trocar).toHaveBeenCalledTimes(1);
    expect(trocar).toHaveBeenCalledWith("quadro");
  });

  it("todo botão é type=button (nunca envia formulário) e repassa data-testid do grupo", () => {
    render(
      <form>
        <SegmentedControl options={opcoes} value="quadro" onValueChange={() => {}} ariaLabel="Visão" data-testid="alternador" />
      </form>,
    );
    for (const b of screen.getAllByRole("button")) expect(b.getAttribute("type")).toBe("button");
    expect(screen.getByTestId("alternador")).toBeTruthy();
  });
});
