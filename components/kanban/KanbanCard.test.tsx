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

describe("KanbanCard — estrutura do v14 e pendência (DS v2.4)", () => {
  it("não desenha barra nem borda colorida da etapa", () => {
    const { container } = montar({ lead: lead() });
    expect(container.querySelector("[data-stage-bar]")).toBeNull();
  });

  it('rodapé: "Responsável · Nome" em texto, sem avatar do responsável', () => {
    const { container } = montar({
      lead: lead({ owner_user_id: "u1", owner_kind: "user" }),
      ownerNames: new Map([["u1", "Ana Souza"]]),
    });
    expect(container).toHaveTextContent("Responsável · Ana Souza");
    expect(container.querySelectorAll("[data-slot='avatar']").length).toBeLessThanOrEqual(1);
  });

  it("sem responsável, o rodapé diz isso", () => {
    const { container } = montar({ lead: lead() });
    expect(container).toHaveTextContent("Sem responsável");
  });

  it("o botão de conversa só existe quando há conversa de WhatsApp", () => {
    const sem = montar({ lead: lead() });
    expect(sem.queryByLabelText("Abrir conversa")).toBeNull();
    sem.unmount();
    const com = montar({
      lead: lead({
        conversa: { id: "c1", channel: "whatsapp", preview: "oi", unread: 0 } as Lead["conversa"],
      }),
    });
    expect(com.getByLabelText("Abrir conversa")).toBeInTheDocument();
  });

  it("a pendência do agente tinge a faixa de ação", () => {
    const { container } = montar({
      lead: lead({
        next_action: { label: "Enviar proposta", seq: 1, proposed_at: "2026-12-18T10:00:00Z" },
      }),
    });
    const faixa = container.querySelector<HTMLElement>("[data-pendencia]")!;
    expect(faixa.dataset.pendencia).toBe("accent");
    expect(faixa.className).toContain("bg-accent-soft");
    expect(faixa).toHaveTextContent("Enviar proposta");
  });

  it("negócio esfriando tinge a faixa de aviso, com texto", () => {
    const { container } = montar({
      lead: lead(),
      coolingIds: new Set(["l1"]),
    });
    const faixa = container.querySelector<HTMLElement>("[data-pendencia]")!;
    expect(faixa.dataset.pendencia).toBe("warning");
    expect(faixa.className).toContain("bg-warning-bg");
    expect(faixa.textContent?.trim()).not.toBe("");
  });

  it("sem pendência, a faixa não é tingida", () => {
    const { container } = montar({ lead: lead() });
    expect(container.querySelector("[data-pendencia]")).toBeNull();
  });
});
