import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { DragDropContext } from "@hello-pangea/dnd";
import { describe, expect, it, vi } from "vitest";

import type { Stage } from "@/lib/kanban/types";
import type { Lead } from "@/lib/types/leads";
import { StageColumn } from "./StageColumn";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const etapa = { id: "s1", name: "Pago", color: "#84CC16", is_lost: false } as Stage;
const lead = (id: string, cents: number | null): Lead =>
  ({
    id,
    stage_id: "s1",
    title: `Lead ${id}`,
    status: "open",
    value_cents: cents,
    currency: "BRL",
    owner_kind: null,
    tags: [],
    stage_changed_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
    position_in_stage: 1,
  }) as unknown as Lead;

function montar(leads: Lead[], onAddLead?: (id: string) => void) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <DragDropContext onDragEnd={() => {}}>
        <StageColumn stage={etapa} leads={leads} pipelineId="p1" onAddLead={onAddLead} />
      </DragDropContext>
    </QueryClientProvider>,
  );
}

describe("StageColumn — cabeçalho do v14", () => {
  it("a cor da etapa vive só na bolinha; a moldura é transparente", () => {
    const { container } = montar([lead("a", 1000)]);
    const bolinha = container.querySelector<HTMLElement>("[data-cor-da-etapa]")!;
    expect(bolinha.style.backgroundColor).toBe("rgb(132, 204, 22)");
    expect(container.querySelector("h2")!.className).not.toContain("border");
    const moldura = container.querySelector("[data-rolagem-da-etapa]")!.parentElement!;
    expect(moldura.className).toContain("bg-transparent");
  });

  it("mostra o contador e o total da etapa; o botão + adiciona o lead na etapa", () => {
    const onAdd = vi.fn();
    montar([lead("a", 100000), lead("b", 50000)], onAdd);
    expect(screen.getByLabelText("2 leads")).toHaveTextContent("2");
    expect(screen.getByText(/1\.500/)).toBeInTheDocument();
    screen.getByRole("button", { name: /Adicionar lead: Pago/ }).click();
    expect(onAdd).toHaveBeenCalledWith("s1");
  });

  it("sem valor nenhum, não escreve total zerado", () => {
    montar([lead("a", null)]);
    expect(screen.queryByText(/R\$\s?0,00/)).toBeNull();
  });
});
