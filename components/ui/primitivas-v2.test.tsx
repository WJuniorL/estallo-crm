import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";

/**
 * Lote 2 do Design System v2 muda só a aparência de Button, Badge e Switch. Estes casos
 * prendem o que NÃO pode mudar: eventos, `disabled`, `type`, `asChild`, `ref` e o estado.
 */
describe("Button", () => {
  it("clica uma vez por clique e entrega o evento", async () => {
    const aoClicar = vi.fn();
    render(<Button onClick={aoClicar}>Salvar</Button>);
    await userEvent.setup().click(screen.getByRole("button", { name: "Salvar" }));
    expect(aoClicar).toHaveBeenCalledTimes(1);
  });

  it("desabilitado não executa, em nenhuma variante", async () => {
    const aoClicar = vi.fn();
    const variantes = [
      "primary",
      "default",
      "secondary",
      "outline",
      "ghost",
      "destructive",
      "link",
    ] as const;
    render(
      <>
        {variantes.map((v) => (
          <Button key={v} variant={v} disabled onClick={aoClicar}>
            {v}
          </Button>
        ))}
      </>,
    );
    const user = userEvent.setup();
    for (const v of variantes) {
      const b = screen.getByRole("button", { name: v });
      expect(b).toBeDisabled();
      await user.click(b);
    }
    expect(aoClicar).not.toHaveBeenCalled();
  });

  it("preserva type, ref e asChild (o filho continua sendo o elemento)", () => {
    const ref = React.createRef<HTMLButtonElement>();
    render(
      <>
        <Button ref={ref} type="submit">
          Enviar
        </Button>
        <Button asChild>
          <a href="/destino">Ir</a>
        </Button>
      </>,
    );
    expect(ref.current).toBe(screen.getByRole("button", { name: "Enviar" }));
    expect(ref.current).toHaveAttribute("type", "submit");
    const link = screen.getByRole("link", { name: "Ir" });
    expect(link).toHaveAttribute("href", "/destino");
    expect(link.className).toContain("--ui-action-bg");
  });

  it("alvo de toque de 44px abaixo de lg em todos os tamanhos", () => {
    for (const size of ["sm", "default", "md", "lg", "icon"] as const) {
      const { unmount } = render(
        <Button size={size} type="button" onClick={() => {}}>
          x
        </Button>,
      );
      expect(screen.getByRole("button").className).toContain("h-11");
      unmount();
    }
  });
});

describe("Switch", () => {
  it("alterna, avisa o novo valor e expõe o estado", async () => {
    const aoMudar = vi.fn();
    render(<Switch aria-label="Ligar" onCheckedChange={aoMudar} />);
    const s = screen.getByRole("switch", { name: "Ligar" });
    expect(s).toHaveAttribute("aria-checked", "false");
    await userEvent.setup().click(s);
    expect(aoMudar).toHaveBeenCalledWith(true);
    expect(aoMudar).toHaveBeenCalledTimes(1);
  });

  it("controlado: só muda quando o pai muda; teclado alterna com espaço", async () => {
    const aoMudar = vi.fn();
    const { rerender } = render(
      <Switch aria-label="Ligar" checked={false} onCheckedChange={aoMudar} />,
    );
    const user = userEvent.setup();
    screen.getByRole("switch").focus();
    await user.keyboard(" ");
    expect(aoMudar).toHaveBeenCalledWith(true);
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "false");
    rerender(<Switch aria-label="Ligar" checked onCheckedChange={aoMudar} />);
    expect(screen.getByRole("switch")).toHaveAttribute("data-state", "checked");
  });

  it("desabilitado não alterna", async () => {
    const aoMudar = vi.fn();
    render(<Switch aria-label="Ligar" disabled onCheckedChange={aoMudar} />);
    await userEvent.setup().click(screen.getByRole("switch"));
    expect(aoMudar).not.toHaveBeenCalled();
  });
});

describe("Badge", () => {
  it("mostra o conteúdo, aceita className e repassa atributos", () => {
    render(
      <Badge variant="success" className="extra" data-testid="b">
        Ativa
      </Badge>,
    );
    const b = screen.getByTestId("b");
    expect(b).toHaveTextContent("Ativa");
    expect(b.className).toContain("extra");
  });

  it("toda variante, inclusive os aliases do shadcn, produz classes", () => {
    for (const v of [
      "default",
      "neutral",
      "success",
      "warning",
      "error",
      "info",
      "secondary",
      "destructive",
      "outline",
    ] as const) {
      const { unmount } = render(<Badge variant={v} data-testid="b" />);
      expect(screen.getByTestId("b").className).toContain("rounded-sm");
      unmount();
    }
  });
});
