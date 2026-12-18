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

  describe("dentro de um formulário (substituto do select nativo)", () => {
    const filtros = [
      { value: "", label: "Todas", sinonimos: "" },
      { value: "google_ads", label: "Google Ads", sinonimos: "" },
    ];

    it("envia o valor escolhido pelo nome, e o inicial sem mexer", async () => {
      const user = userEvent.setup();
      render(
        <form aria-label="filtros">
          <Combobox name="plataforma" defaultValue="" options={filtros} placeholder="Plataforma" />
        </form>,
      );
      const form = screen.getByRole("form") as HTMLFormElement;
      expect(new FormData(form).get("plataforma")).toBe("");
      await user.click(screen.getByRole("combobox"));
      await user.click(screen.getByRole("option", { name: /Google Ads/ }));
      expect(new FormData(form).get("plataforma")).toBe("google_ads");
      expect(screen.getByRole("combobox")).toHaveTextContent("Google Ads");
    });

    it("aceita a opção de valor vazio como escolha (Todas)", async () => {
      const user = userEvent.setup();
      render(<Combobox defaultValue="google_ads" options={filtros} placeholder="Plataforma" />);
      await user.click(screen.getByRole("combobox"));
      await user.click(screen.getByRole("option", { name: /Todas/ }));
      expect(screen.getByRole("combobox")).toHaveTextContent("Todas");
    });

    it("obrigatório sem escolha reprova a validação do formulário; com escolha, passa", async () => {
      const user = userEvent.setup();
      render(
        <form aria-label="f">
          <Combobox name="funil" required options={opcoes} placeholder="Funil" />
        </form>,
      );
      const form = screen.getByRole("form") as HTMLFormElement;
      expect(form.checkValidity()).toBe(false);
      expect(screen.getByRole("combobox")).toHaveAttribute("aria-required", "true");
      await user.click(screen.getByRole("combobox"));
      await user.click(screen.getByRole("option", { name: /Atribuir/ }));
      expect(form.checkValidity()).toBe(true);
    });

    it("campo inválido leva o foco ao gatilho, e o rótulo (htmlFor) aponta para ele", () => {
      render(
        <form aria-label="f">
          <label htmlFor="funil-id">Funil</label>
          <Combobox id="funil-id" name="funil" required options={opcoes} placeholder="Escolha" />
        </form>,
      );
      expect(screen.getByLabelText("Funil")).toBe(screen.getByRole("combobox"));
      (screen.getByRole("form") as HTMLFormElement).reportValidity();
      expect(screen.getByRole("combobox")).toHaveFocus();
    });

    it("desabilitado não abre", async () => {
      const user = userEvent.setup();
      render(<Combobox disabled options={opcoes} placeholder="Ação" />);
      await user.click(screen.getByRole("combobox"));
      expect(screen.queryByRole("listbox")).toBeNull();
    });
  });
});
