import * as React from "react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

/**
 * Lote 4 do Design System v2 muda só a aparência de Dialog, AlertDialog, Sheet, DropdownMenu,
 * Popover, Tooltip e Tabs. Estes casos prendem o que NÃO pode mudar: abrir, fechar, Esc,
 * retorno do foco, callbacks, itens desabilitados e a navegação por teclado.
 */
beforeAll(() => {
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.scrollIntoView ??= () => {};
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

describe("Dialog", () => {
  function Exemplo({ aoMudar }: { aoMudar: (a: boolean) => void }) {
    return (
      <Dialog onOpenChange={aoMudar}>
        <DialogTrigger>Abrir</DialogTrigger>
        <DialogContent>
          <DialogTitle>Novo contato</DialogTitle>
          <DialogDescription>Preencha os dados.</DialogDescription>
          <input aria-label="nome" />
        </DialogContent>
      </Dialog>
    );
  }

  it("abre com título e descrição acessíveis, e Esc fecha devolvendo o foco ao gatilho", async () => {
    const aoMudar = vi.fn();
    render(<Exemplo aoMudar={aoMudar} />);
    const user = userEvent.setup();
    const gatilho = screen.getByRole("button", { name: "Abrir" });
    await user.click(gatilho);
    const dialogo = await screen.findByRole("dialog", { name: "Novo contato" });
    expect(dialogo).toHaveAccessibleDescription("Preencha os dados.");
    expect(aoMudar).toHaveBeenLastCalledWith(true);
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(aoMudar).toHaveBeenLastCalledWith(false);
    expect(gatilho).toHaveFocus();
  });

  it("o botão Fechar fecha, mantém o alvo de 44px abaixo de lg e a centralização", async () => {
    render(<Exemplo aoMudar={() => {}} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Abrir" }));
    const dialogo = await screen.findByRole("dialog");
    expect(dialogo.className).toContain("translate-x-[-50%]");
    expect(dialogo.className).toContain("translate-y-[-50%]");
    expect(dialogo.className).toContain("ds-modal");
    const fechar = screen.getByRole("button", { name: "Fechar" });
    expect(fechar.className).toContain("p-3.5");
    expect(fechar.className).toContain("-m-3.5");
    await user.click(fechar);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

describe("AlertDialog", () => {
  function Exemplo({
    aoConfirmar,
    aoCancelar,
  }: {
    aoConfirmar: () => void;
    aoCancelar: () => void;
  }) {
    return (
      <AlertDialog>
        <AlertDialogTrigger>Excluir</AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir contato?</AlertDialogTitle>
            <AlertDialogDescription>Não dá para desfazer.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={aoCancelar}>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={aoConfirmar}>Excluir de vez</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    );
  }

  it("confirmar chama a ação uma vez e fecha; cancelar não confirma", async () => {
    const aoConfirmar = vi.fn();
    const aoCancelar = vi.fn();
    render(<Exemplo aoConfirmar={aoConfirmar} aoCancelar={aoCancelar} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Excluir" }));
    expect(
      await screen.findByRole("alertdialog", { name: "Excluir contato?" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(aoCancelar).toHaveBeenCalledTimes(1);
    expect(aoConfirmar).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());

    await user.click(screen.getByRole("button", { name: "Excluir" }));
    await user.click(await screen.findByRole("button", { name: "Excluir de vez" }));
    expect(aoConfirmar).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });

  it("Esc cancela sem confirmar", async () => {
    const aoConfirmar = vi.fn();
    render(<Exemplo aoConfirmar={aoConfirmar} aoCancelar={() => {}} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Excluir" }));
    await screen.findByRole("alertdialog");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(aoConfirmar).not.toHaveBeenCalled();
  });
});

describe("Sheet", () => {
  it("abre pelo lado pedido, fecha com Esc e pelo botão Fechar", async () => {
    render(
      <Sheet>
        <SheetTrigger>Abrir gaveta</SheetTrigger>
        <SheetContent side="left">
          <SheetTitle>Filtros</SheetTitle>
          <SheetDescription>Refine a lista.</SheetDescription>
        </SheetContent>
      </Sheet>,
    );
    const user = userEvent.setup();
    const gatilho = screen.getByRole("button", { name: "Abrir gaveta" });
    await user.click(gatilho);
    const gaveta = await screen.findByRole("dialog", { name: "Filtros" });
    expect(gaveta).toHaveAttribute("data-lado", "left");
    expect(gaveta.className).toContain("ds-gaveta");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(gatilho).toHaveFocus();

    await user.click(gatilho);
    await user.click(await screen.findByRole("button", { name: "Fechar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

describe("DropdownMenu", () => {
  function Exemplo(p: {
    aoEscolher: () => void;
    aoDesabilitado: () => void;
    aoMarcar: (v: boolean) => void;
    aoRadio: (v: string) => void;
    aoSub: () => void;
  }) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger>Ações</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onSelect={p.aoEscolher}>Editar</DropdownMenuItem>
          <DropdownMenuItem disabled onSelect={p.aoDesabilitado}>
            Arquivar
          </DropdownMenuItem>
          <DropdownMenuCheckboxItem checked={false} onCheckedChange={p.aoMarcar}>
            Destacar
          </DropdownMenuCheckboxItem>
          <DropdownMenuRadioGroup value="a" onValueChange={p.aoRadio}>
            <DropdownMenuRadioItem value="a">Ordem A</DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="b">Ordem B</DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>Responsável</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuItem onSelect={p.aoSub}>Maria</DropdownMenuItem>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }
  const novos = () => ({
    aoEscolher: vi.fn(),
    aoDesabilitado: vi.fn(),
    aoMarcar: vi.fn(),
    aoRadio: vi.fn(),
    aoSub: vi.fn(),
  });

  it("abrir não executa nada; escolher um item executa uma vez e fecha", async () => {
    const f = novos();
    render(<Exemplo {...f} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Ações" }));
    await screen.findByRole("menu");
    expect(f.aoEscolher).not.toHaveBeenCalled();
    await user.click(screen.getByRole("menuitem", { name: "Editar" }));
    expect(f.aoEscolher).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  });

  it("todo item habilitado tem cursor de ação e fundo de hover; o desabilitado não recebe o mouse", async () => {
    render(<Exemplo {...novos()} />);
    await userEvent.setup().click(screen.getByRole("button", { name: "Ações" }));
    for (const [papel, nome] of [
      ["menuitem", "Editar"],
      ["menuitemcheckbox", "Destacar"],
      ["menuitemradio", "Ordem A"],
      ["menuitem", "Responsável"],
    ] as const) {
      const item = await screen.findByRole(papel, { name: nome });
      expect(item, nome).toHaveClass("cursor-pointer", "focus:bg-(--ui-option-hover)");
    }
    const desabilitado = screen.getByRole("menuitem", { name: "Arquivar" });
    expect(desabilitado).toHaveAttribute("data-disabled");
    expect(desabilitado).toHaveClass("data-[disabled]:pointer-events-none");
  });

  it("item desabilitado não executa; checkbox e radio entregam o valor", async () => {
    const f = novos();
    render(<Exemplo {...f} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Ações" }));
    const desab = await screen.findByRole("menuitem", { name: "Arquivar" });
    expect(desab).toHaveAttribute("aria-disabled", "true");
    await user.click(desab).catch(() => {});
    expect(f.aoDesabilitado).not.toHaveBeenCalled();
    await user.click(screen.getByRole("menuitemcheckbox", { name: "Destacar" }));
    expect(f.aoMarcar).toHaveBeenCalledWith(true);
    await user.click(screen.getByRole("button", { name: "Ações" }));
    await user.click(await screen.findByRole("menuitemradio", { name: "Ordem B" }));
    expect(f.aoRadio).toHaveBeenCalledWith("b");
  });

  it("Esc fecha e devolve o foco; setas navegam; submenu abre com seta direita", async () => {
    const f = novos();
    render(<Exemplo {...f} />);
    const user = userEvent.setup();
    const gatilho = screen.getByRole("button", { name: "Ações" });
    gatilho.focus();
    await user.keyboard("{Enter}");
    await screen.findByRole("menu");
    // abrir pelo teclado já foca o primeiro item; a seta pula o item desabilitado
    await waitFor(() => expect(screen.getByRole("menuitem", { name: "Editar" })).toHaveFocus());
    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("menuitemcheckbox", { name: "Destacar" })).toHaveFocus();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    expect(gatilho).toHaveFocus();

    await user.keyboard("{Enter}");
    await screen.findByRole("menu");
    const sub = screen.getByRole("menuitem", { name: "Responsável" });
    sub.focus();
    await user.keyboard("{ArrowRight}");
    const maria = await screen.findByRole("menuitem", { name: "Maria" });
    await user.click(maria);
    expect(f.aoSub).toHaveBeenCalledTimes(1);
  });
});

describe("Popover", () => {
  it("abre pelo gatilho e Esc fecha", async () => {
    render(
      <Popover>
        <PopoverTrigger>Filtro</PopoverTrigger>
        <PopoverContent>
          <button type="button">Aplicar</button>
        </PopoverContent>
      </Popover>,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Filtro" }));
    expect(await screen.findByRole("button", { name: "Aplicar" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("button", { name: "Aplicar" })).toBeNull());
  });
});

describe("Tooltip", () => {
  it("abre quando o gatilho recebe foco e explica o texto com role tooltip", async () => {
    render(
      <TooltipProvider delayDuration={0}>
        <Tooltip>
          <TooltipTrigger>Info</TooltipTrigger>
          <TooltipContent>Explicação curta</TooltipContent>
        </Tooltip>
      </TooltipProvider>,
    );
    await userEvent.setup().tab();
    const dicas = await screen.findAllByText("Explicação curta");
    expect(dicas.length).toBeGreaterThan(0);
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Explicação curta");
  });
});

describe("Tabs", () => {
  function Exemplo({ aoMudar }: { aoMudar: (v: string) => void }) {
    return (
      <Tabs defaultValue="a" onValueChange={aoMudar}>
        <TabsList>
          <TabsTrigger value="a">Minhas</TabsTrigger>
          <TabsTrigger value="b">Templates</TabsTrigger>
          <TabsTrigger value="c" disabled>
            Histórico
          </TabsTrigger>
        </TabsList>
        <TabsContent value="a">Conteúdo A</TabsContent>
        <TabsContent value="b">Conteúdo B</TabsContent>
      </Tabs>
    );
  }

  it("clicar troca o painel e avisa uma vez; a desabilitada não ativa", async () => {
    const aoMudar = vi.fn();
    render(<Exemplo aoMudar={aoMudar} />);
    const user = userEvent.setup();
    expect(screen.getByRole("tab", { name: "Minhas" })).toHaveAttribute("data-state", "active");
    await user.click(screen.getByRole("tab", { name: "Templates" }));
    expect(aoMudar).toHaveBeenCalledTimes(1);
    expect(aoMudar).toHaveBeenCalledWith("b");
    expect(screen.getByText("Conteúdo B")).toBeVisible();
    expect(screen.queryByText("Conteúdo A")).toBeNull();
    await user.click(screen.getByRole("tab", { name: "Histórico" })).catch(() => {});
    expect(aoMudar).toHaveBeenCalledTimes(1);
  });

  it("seta direita ativa a aba seguinte (pula a desabilitada)", async () => {
    const aoMudar = vi.fn();
    render(<Exemplo aoMudar={aoMudar} />);
    const user = userEvent.setup();
    screen.getByRole("tab", { name: "Minhas" }).focus();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Templates" })).toHaveFocus();
    expect(aoMudar).toHaveBeenLastCalledWith("b");
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Minhas" })).toHaveFocus();
  });
});
