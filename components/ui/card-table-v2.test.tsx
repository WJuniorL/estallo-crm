import * as React from "react";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

/**
 * Lote 6 do Design System v2 muda só a aparência de Card e Table. Estes casos prendem o que NÃO
 * pode mudar: a estrutura semântica (tabela de verdade, cabeçalhos associados), os atributos
 * repassados, o `ref` e o conteúdo.
 */
describe("Card", () => {
  it("renderiza título, descrição e conteúdo, e repassa atributos e ref", () => {
    const ref = React.createRef<HTMLDivElement>();
    render(
      <Card ref={ref} data-testid="cartao" aria-label="Resumo" className="extra">
        <CardHeader>
          <CardTitle>Vendas</CardTitle>
          <CardDescription>Últimos 30 dias</CardDescription>
        </CardHeader>
        <CardContent>42</CardContent>
      </Card>,
    );
    const cartao = screen.getByTestId("cartao");
    expect(ref.current).toBe(cartao);
    expect(cartao).toHaveClass("extra");
    expect(cartao).toHaveAttribute("aria-label", "Resumo");
    expect(screen.getByText("Vendas")).toBeInTheDocument();
    expect(screen.getByText("Últimos 30 dias")).toBeInTheDocument();
    expect(screen.getByText("42")).toBeInTheDocument();
  });

  it("o título usa a fonte de títulos e a descrição o texto secundário (tokens do sistema)", () => {
    render(
      <Card>
        <CardTitle>Vendas</CardTitle>
        <CardDescription>Contexto</CardDescription>
      </Card>,
    );
    expect(screen.getByText("Vendas").className).toContain("var(--ui-font-title)");
    expect(screen.getByText("Contexto").className).toContain("var(--ui-text-secondary)");
  });
});

describe("Table", () => {
  const montar = (onClick?: () => void) =>
    render(
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Nome</TableHead>
            <TableHead>Total</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow data-state="selected" onClick={onClick}>
            <TableCell>Ana</TableCell>
            <TableCell>10</TableCell>
          </TableRow>
        </TableBody>
      </Table>,
    );

  it("mantém a semântica: cabeçalhos de coluna e células associadas", () => {
    montar();
    expect(screen.getAllByRole("columnheader").map((c) => c.textContent)).toEqual([
      "Nome",
      "Total",
    ]);
    expect(screen.getByRole("cell", { name: "Ana" })).toBeInTheDocument();
    expect(screen.getAllByRole("row")).toHaveLength(2);
  });

  it("a linha repassa o clique e o estado selecionado, e usa os tokens de tabela", () => {
    let cliques = 0;
    montar(() => cliques++);
    const linha = screen.getByRole("cell", { name: "Ana" }).closest("tr")!;
    linha.click();
    expect(cliques).toBe(1);
    expect(linha).toHaveAttribute("data-state", "selected");
    expect(linha.className).toContain("(--ui-selected-bg)");
    expect(linha.className).toContain("(--ui-table-row-hover)");
  });

  it("o cabeçalho usa texto secundário em peso 600 sobre o fundo de cabeçalho do dashboard", () => {
    montar();
    const th = screen.getByRole("columnheader", { name: "Nome" });
    expect(th.className).toContain("var(--ui-text-secondary)");
    expect(th.className).toContain("font-semibold");
    expect(th.className).toContain("bg-(--ui-table-head-bg)");
  });
});
