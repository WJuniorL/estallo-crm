import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Combobox } from "@/components/ui/combobox";

const opcoes = [
  { value: "add_tag", label: "Adicionar etiqueta", sinonimos: "tag marcador" },
  { value: "assign", label: "Atribuir responsável", sinonimos: "dono vendedor" },
];

describe("Combobox", () => {
  it("mostra o placeholder e o nome da opção escolhida", () => {
    const { rerender } = render(
      <Combobox value="" onValueChange={() => {}} options={opcoes} placeholder="Ação" />,
    );
    expect(screen.getByRole("combobox")).toHaveTextContent("Ação");
    rerender(
      <Combobox value="assign" onValueChange={() => {}} options={opcoes} placeholder="Ação" />,
    );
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
    render(
      <Combobox
        value=""
        onValueChange={() => {}}
        options={opcoes}
        placeholder="Ação"
        emptyText="Nada aqui"
      />,
    );
    await user.click(screen.getByRole("combobox"));
    await user.type(screen.getByRole("textbox"), "zzzqqq");
    expect(screen.queryAllByRole("option")).toHaveLength(0);
    expect(screen.getByText("Nada aqui")).toBeInTheDocument();
  });
});

describe("Combobox — só a confirmação explícita muda o valor", () => {
  const abrir = async (props: Partial<React.ComponentProps<typeof Combobox>> = {}) => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(
      <Combobox
        value=""
        onValueChange={onValueChange}
        options={opcoes}
        placeholder="Ação"
        {...props}
      />,
    );
    await user.click(screen.getByRole("combobox"));
    return { user, onValueChange, busca: screen.getByRole("textbox") };
  };
  const ativa = () => document.querySelector('[role="option"][data-active="true"]');

  it("abrir, pesquisar e percorrer não confirmam nada; Esc preserva e devolve o foco", async () => {
    const { user, onValueChange, busca } = await abrir({ value: "assign" });
    await user.type(busca, "etiqueta");
    await user.clear(busca);
    await user.keyboard("{ArrowUp}{ArrowDown}{ArrowUp}{Escape}");
    expect(onValueChange).not.toHaveBeenCalled();
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(screen.getByRole("combobox")).toHaveTextContent("Atribuir responsável");
    expect(screen.getByRole("combobox")).toHaveFocus();
  });

  it("abre sobre a opção escolhida: Enter logo após abrir não troca o valor", async () => {
    const { user, onValueChange, busca } = await abrir({ value: "assign" });
    expect(ativa()).toHaveTextContent("Atribuir responsável");
    expect(busca).toHaveAttribute("aria-activedescendant", ativa()?.id);
    await user.keyboard("{Enter}");
    expect(onValueChange.mock.calls).toEqual([["assign"]]);
  });

  it("“Adicionar ação”: Enter logo após abrir não executa; com seta, executa uma vez", async () => {
    const { user, onValueChange } = await abrir({ semValorSelecionado: true });
    expect(ativa()).toBeNull();
    await user.keyboard("{Enter}");
    expect(onValueChange).not.toHaveBeenCalled();
    await user.keyboard("{ArrowDown}{Enter}{Enter}");
    expect(onValueChange.mock.calls).toEqual([["add_tag"]]);
  });

  it("cada abertura confirma uma vez, e a próxima abertura volta a confirmar", async () => {
    // A trava contra o SEGUNDO clique de um duplo clique (`jaConfirmou`) vale na
    // janela da animação de saída, em que a lista ainda está na tela. O jsdom a
    // remove na hora, então ali o teste não a enxerga: a prova é no navegador
    // (evidence/design-system-v2-piloto, "duplo clique em Adicionar ação").
    const { user, onValueChange } = await abrir({ semValorSelecionado: true });
    await user.click(screen.getByRole("option", { name: "Adicionar etiqueta" }));
    expect(onValueChange).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("combobox"));
    await user.click(screen.getByRole("option", { name: "Adicionar etiqueta" }));
    expect(onValueChange).toHaveBeenCalledTimes(2);
  });

  it("Enter segurado e Enter de composição de acento não confirmam", async () => {
    const { onValueChange, busca } = await abrir({ value: "assign" });
    fireEvent.keyDown(busca, { key: "Enter", repeat: true });
    fireEvent.keyDown(busca, { key: "Enter", isComposing: true });
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it("as setas pulam a opção desabilitada, e clicar nela não confirma", async () => {
    const { user, onValueChange } = await abrir({
      options: [
        { value: "a", label: "Primeira" },
        { value: "b", label: "Bloqueada", disabled: true },
        { value: "c", label: "Terceira" },
      ],
    });
    fireEvent.click(screen.getByRole("option", { name: "Bloqueada" }));
    expect(onValueChange).not.toHaveBeenCalled();
    await user.keyboard("{ArrowDown}{ArrowDown}{Enter}");
    expect(onValueChange.mock.calls).toEqual([["c"]]);
  });

  it("catálogo que recarrega com a lista aberta não troca a opção ativa", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    const tela = (options: typeof opcoes) => (
      <Combobox value="" onValueChange={onValueChange} options={options} placeholder="Ação" />
    );
    const { rerender } = render(tela(opcoes));
    await user.click(screen.getByRole("combobox"));
    await user.keyboard("{ArrowDown}");
    rerender(tela([{ value: "novo", label: "Chegou agora", sinonimos: "" }, ...opcoes]));
    await user.keyboard("{Enter}");
    expect(onValueChange.mock.calls).toEqual([["add_tag"]]);
  });
});
