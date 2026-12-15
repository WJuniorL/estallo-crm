import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Combobox } from "@/components/ui/combobox";

const opcoes = [
  { value: "add_tag", label: "Adicionar etiqueta", sinonimos: "tag marcador" },
  { value: "assign", label: "Atribuir responsável", sinonimos: "dono vendedor" },
];

describe("Combobox", () => {
  it("mostra o placeholder e o nome da opção escolhida", () => {
    const { rerender } = render(<Combobox value="" onValueChange={() => {}} options={opcoes} placeholder="Ação" />);
    expect(screen.getByRole("combobox")).toHaveTextContent("Ação");
    rerender(<Combobox value="assign" onValueChange={() => {}} options={opcoes} placeholder="Ação" />);
    expect(screen.getByRole("combobox")).toHaveTextContent("Atribuir responsável");
  });

  it("acha por sinônimo e com erro de digitação, e escolhe com Enter", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(<Combobox value="" onValueChange={onValueChange} options={opcoes} placeholder="Ação" />);
    await user.click(screen.getByRole("combobox"));
    await user.type(screen.getByRole("textbox"), "marcdor");
    expect(screen.getAllByRole("option")).toHaveLength(1);
    expect(screen.getByRole("option")).toHaveTextContent("Adicionar etiqueta");
    await user.keyboard("{Enter}");
    expect(onValueChange).toHaveBeenCalledWith("add_tag");
  });

  it("sem resultado mostra a mensagem, sem opção", async () => {
    const user = userEvent.setup();
    render(<Combobox value="" onValueChange={() => {}} options={opcoes} placeholder="Ação" emptyText="Nada aqui" />);
    await user.click(screen.getByRole("combobox"));
    await user.type(screen.getByRole("textbox"), "zzzqqq");
    expect(screen.queryAllByRole("option")).toHaveLength(0);
    expect(screen.getByText("Nada aqui")).toBeInTheDocument();
  });
});
