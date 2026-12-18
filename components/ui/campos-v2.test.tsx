import * as React from "react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

/**
 * Lote 3 do Design System v2 muda só a aparência de Input, Textarea, Label e Select. Estes
 * casos prendem o que NÃO pode mudar: valor, eventos, atributos repassados, `ref`, a
 * associação rótulo→campo e o valor que o Select entrega e envia no formulário.
 */
beforeAll(() => {
  // Radix Select usa pointer capture e scrollIntoView; o jsdom não tem nenhum.
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.scrollIntoView ??= () => {};
});

describe("Input", () => {
  it("entrega o valor digitado e repassa os atributos ao <input>", async () => {
    const aoMudar = vi.fn();
    const ref = React.createRef<HTMLInputElement>();
    render(
      <Input
        ref={ref}
        name="email"
        type="email"
        required
        autoComplete="email"
        placeholder="voce@empresa.com"
        aria-invalid="true"
        onChange={(e) => aoMudar(e.target.value)}
      />,
    );
    const campo = screen.getByPlaceholderText("voce@empresa.com");
    expect(ref.current).toBe(campo);
    expect(campo).toHaveAttribute("type", "email");
    expect(campo).toHaveAttribute("name", "email");
    expect(campo).toBeRequired();
    expect(campo).toHaveAttribute("autocomplete", "email");
    expect(campo).toHaveAttribute("aria-invalid", "true");
    await userEvent.setup().type(campo, "ab");
    expect(aoMudar).toHaveBeenLastCalledWith("ab");
  });

  it("desabilitado não aceita digitação", async () => {
    const aoMudar = vi.fn();
    render(<Input disabled placeholder="x" onChange={aoMudar} />);
    await userEvent.setup().type(screen.getByPlaceholderText("x"), "abc");
    expect(aoMudar).not.toHaveBeenCalled();
  });

  it("mantém 16px no toque (sem zoom do Safari) e a altura de 44px abaixo de lg", () => {
    render(<Input placeholder="x" />);
    const c = screen.getByPlaceholderText("x").className;
    expect(c).toMatch(/(^| )text-base( |$)/);
    expect(c).toContain("min-h-11");
    expect(c).toContain("--ui-control-border");
  });

  it("a classe do chamador vence a do componente", () => {
    render(<Input placeholder="x" className="h-8" />);
    expect(screen.getByPlaceholderText("x").className).toContain("h-8");
    expect(screen.getByPlaceholderText("x").className).not.toContain("h-10");
  });
});

describe("Textarea", () => {
  it("entrega o valor, repassa atributos e expõe o ref", async () => {
    const aoMudar = vi.fn();
    const ref = React.createRef<HTMLTextAreaElement>();
    render(
      <Textarea
        ref={ref}
        name="obs"
        rows={4}
        maxLength={50}
        placeholder="obs"
        onChange={(e) => aoMudar(e.target.value)}
      />,
    );
    const campo = screen.getByPlaceholderText("obs");
    expect(ref.current).toBe(campo);
    expect(campo).toHaveAttribute("name", "obs");
    expect(campo).toHaveAttribute("rows", "4");
    expect(campo).toHaveAttribute("maxlength", "50");
    await userEvent.setup().type(campo, "oi");
    expect(aoMudar).toHaveBeenLastCalledWith("oi");
  });

  it("mantém 16px no toque e a altura mínima de 80px", () => {
    render(<Textarea placeholder="x" />);
    const c = screen.getByPlaceholderText("x").className;
    expect(c).toMatch(/(^| )text-base( |$)/);
    expect(c).toContain("min-h-[80px]");
  });

  it("desabilitado não aceita digitação", async () => {
    const aoMudar = vi.fn();
    render(<Textarea disabled placeholder="x" onChange={aoMudar} />);
    await userEvent.setup().type(screen.getByPlaceholderText("x"), "abc");
    expect(aoMudar).not.toHaveBeenCalled();
  });
});

describe("Label", () => {
  it("clicar no rótulo leva o foco ao campo associado", async () => {
    render(
      <div>
        <Label htmlFor="nome">Nome</Label>
        <Input id="nome" />
      </div>,
    );
    await userEvent.setup().click(screen.getByText("Nome"));
    expect(screen.getByLabelText("Nome")).toHaveFocus();
  });

  it("dá nome acessível ao campo e repassa className", () => {
    render(
      <div>
        <Label htmlFor="c" className="minha-classe">
          Cidade
        </Label>
        <Input id="c" />
      </div>,
    );
    expect(screen.getByRole("textbox", { name: "Cidade" })).toBeInTheDocument();
    expect(screen.getByText("Cidade").className).toContain("minha-classe");
  });
});

describe("Select", () => {
  function Exemplo({
    onValueChange,
    disabled,
  }: {
    onValueChange: (v: string) => void;
    disabled?: boolean;
  }) {
    return (
      <form>
        <Select
          name="situacao"
          defaultValue="ativas"
          onValueChange={onValueChange}
          disabled={disabled}
        >
          <SelectTrigger aria-label="Situação">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todas">Todas</SelectItem>
            <SelectItem value="ativas">Ativas</SelectItem>
            <SelectItem value="pausadas" descricao="Sem executar">
              Pausadas
            </SelectItem>
            <SelectItem value="arquivadas" disabled>
              Arquivadas
            </SelectItem>
          </SelectContent>
        </Select>
      </form>
    );
  }

  it("abre, escolhe uma opção e avisa o valor uma única vez", async () => {
    const aoMudar = vi.fn();
    render(<Exemplo onValueChange={aoMudar} />);
    const user = userEvent.setup();
    const gatilho = screen.getByRole("combobox", { name: "Situação" });
    expect(gatilho).toHaveTextContent("Ativas");
    await user.click(gatilho);
    // abrir não confirma nada
    expect(aoMudar).not.toHaveBeenCalled();
    await user.click(await screen.findByRole("option", { name: /Pausadas/ }));
    expect(aoMudar).toHaveBeenCalledTimes(1);
    expect(aoMudar).toHaveBeenCalledWith("pausadas");
    expect(screen.getByRole("combobox", { name: "Situação" })).toHaveTextContent("Pausadas");
  });

  it("Esc fecha sem trocar o valor", async () => {
    const aoMudar = vi.fn();
    render(<Exemplo onValueChange={aoMudar} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("combobox", { name: "Situação" }));
    await screen.findByRole("option", { name: "Todas" });
    await user.keyboard("{Escape}");
    expect(aoMudar).not.toHaveBeenCalled();
    expect(screen.getByRole("combobox", { name: "Situação" })).toHaveTextContent("Ativas");
  });

  it("opção desabilitada não é escolhida", async () => {
    const aoMudar = vi.fn();
    render(<Exemplo onValueChange={aoMudar} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("combobox", { name: "Situação" }));
    const opcao = await screen.findByRole("option", { name: "Arquivadas" });
    expect(opcao).toHaveAttribute("aria-disabled", "true");
    await user.click(opcao).catch(() => {});
    expect(aoMudar).not.toHaveBeenCalled();
  });

  it("desabilitado não abre", async () => {
    render(<Exemplo onValueChange={() => {}} disabled />);
    const gatilho = screen.getByRole("combobox", { name: "Situação" });
    expect(gatilho).toBeDisabled();
    await userEvent
      .setup()
      .click(gatilho)
      .catch(() => {});
    expect(screen.queryByRole("option")).toBeNull();
  });

  it("o valor escolhido vai no formulário pelo name", async () => {
    const { container } = render(<Exemplo onValueChange={() => {}} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("combobox", { name: "Situação" }));
    await user.click(await screen.findByRole("option", { name: "Todas" }));
    const form = container.querySelector("form") as HTMLFormElement;
    expect(new FormData(form).get("situacao")).toBe("todas");
  });
});
