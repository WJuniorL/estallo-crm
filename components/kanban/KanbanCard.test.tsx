import { render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { DragDropContext, Droppable } from "@hello-pangea/dnd";
import { describe, expect, it, vi } from "vitest";

import type { Lead } from "@/lib/types/leads";
import { KanbanCard } from "./KanbanCard";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const lead = (over: Partial<Lead> = {}): Lead =>
  ({
    id: "l1",
    organization_id: "o1",
    pipeline_id: "p1",
    stage_id: "s1",
    contact_id: null,
    title: "Lead de teste",
    description: null,
    status: "open",
    lost_reason: null,
    position_in_stage: 1,
    value_cents: 150000,
    currency: "BRL",
    owner_user_id: null,
    owner_kind: null,
    owner_agent_id: null,
    tags: [],
    stage_changed_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
    ...over,
  }) as Lead;

function montar(props: Partial<Parameters<typeof KanbanCard>[0]> & { lead: Lead }) {
  const qc = new QueryClient();
  return render(
    <QueryClientProvider client={qc}>
      <DragDropContext onDragEnd={() => {}}>
        <Droppable droppableId="s1">
          {(p) => (
            <div ref={p.innerRef} {...p.droppableProps}>
              <KanbanCard stageName="Pago" index={0} pipelineId="p1" {...props} />
              {p.placeholder}
            </div>
          )}
        </Droppable>
      </DragDropContext>
    </QueryClientProvider>,
  );
}

describe("KanbanCard — borda da etapa e pendência (DS v2)", () => {
  it("a borda esquerda tem 4px e usa a cor cadastrada na etapa", () => {
    const { container } = montar({ lead: lead(), stageColor: "#84CC16" });
    const barra = container.querySelector<HTMLElement>("[data-stage-bar]")!;
    expect(barra.className).toContain("w-1");
    expect(barra.style.backgroundColor).toBe("rgb(132, 204, 22)");
  });

  it("etapa sem cor cai na borda neutra, nunca em transparente", () => {
    const { container } = montar({ lead: lead(), stageColor: null });
    expect(container.querySelector<HTMLElement>("[data-stage-bar]")!.style.backgroundColor).toBe(
      "var(--color-border-strong)",
    );
  });

  it("a pendência do agente não muda a borda: tinge a faixa de ação", () => {
    const { container } = montar({
      lead: lead({ next_action: { label: "Enviar proposta", seq: 1, proposed_at: "2026-12-18T10:00:00Z" } }),
      stageColor: "#84cc16",
    });
    expect(container.querySelector<HTMLElement>("[data-stage-bar]")!.style.backgroundColor).toBe(
      "rgb(132, 204, 22)",
    );
    const faixa = container.querySelector<HTMLElement>("[data-pendencia]")!;
    expect(faixa.dataset.pendencia).toBe("accent");
    expect(faixa.className).toContain("bg-accent-soft");
    expect(faixa).toHaveTextContent("Enviar proposta");
  });

  it("negócio esfriando tinge a faixa de aviso, com texto", () => {
    const { container } = montar({
      lead: lead(),
      stageColor: "#84cc16",
      coolingIds: new Set(["l1"]),
    });
    const faixa = container.querySelector<HTMLElement>("[data-pendencia]")!;
    expect(faixa.dataset.pendencia).toBe("warning");
    expect(faixa.className).toContain("bg-warning-bg");
    expect(faixa.textContent?.trim()).not.toBe("");
  });

  it("sem pendência, a faixa não é tingida", () => {
    const { container } = montar({ lead: lead(), stageColor: "#84cc16" });
    expect(container.querySelector("[data-pendencia]")).toBeNull();
  });
});
