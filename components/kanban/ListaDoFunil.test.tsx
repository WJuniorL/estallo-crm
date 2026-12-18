import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Pipeline, Stage } from "@/lib/kanban/types";
import type { Lead } from "@/lib/types/leads";

import { ListaDoFunil } from "./ListaDoFunil";

vi.mock("@/hooks/i18n/useT", () => ({ useT: () => (s: string) => s }));
vi.mock("@/hooks/inbox/useAssignableMembers", () => ({
  useAssignableMembers: () => ({ data: [{ user_id: "u1", full_name: "Ana Souza" }] }),
}));
vi.mock("@/components/tags/ChipDeEtiqueta", () => ({
  ChipDeEtiqueta: ({ tag }: { tag: string }) => <span>{tag}</span>,
}));
vi.mock("./LeadDossier", () => ({
  LeadDossier: ({ lead }: { lead: Lead }) => <div role="dialog">Ficha de {lead.title}</div>,
}));

const etapa = (id: string, name: string, position: number) =>
  ({ id, name, position, color: null, is_won: false, is_lost: false }) as unknown as Stage;
const ETAPAS = [etapa("e1", "Novo", 1), etapa("e2", "Proposta", 2)];
const PIPELINE = { settings: {} } as unknown as Pipeline;

const lead = (id: string, title: string, extra: Partial<Lead> = {}) =>
  ({
    id,
    title,
    stage_id: "e1",
    value_cents: null,
    currency: "BRL",
    owner_user_id: null,
    owner_kind: null,
    owner_agent_id: null,
    tags: [],
    created_at: "2026-12-01T10:00:00.000Z",
    ...extra,
  }) as unknown as Lead;

function montar(leads: Lead[], selectedIds: string[] = [], onSelectionChange = vi.fn()) {
  const qc = new QueryClient();
  render(
    <QueryClientProvider client={qc}>
      <ListaDoFunil
        pipelineId="p1"
        pipeline={PIPELINE}
        stages={ETAPAS}
        leads={leads}
        selectedIds={selectedIds}
        onSelectionChange={onSelectionChange}
      />
    </QueryClientProvider>,
  );
  return onSelectionChange;
}

afterEach(cleanup);

describe("ListaDoFunil", () => {
  it("mostra etapa, responsável, valor e tags de cada negócio", () => {
    montar([
      lead("a", "Pedido da Maria", {
        stage_id: "e2",
        owner_user_id: "u1",
        owner_kind: "user",
        value_cents: 150000,
        tags: ["vip", "b", "c"],
        contact_name: "Maria",
      }),
    ]);
    const linha = screen.getByText("Pedido da Maria").closest("tr") as HTMLElement;
    expect(within(linha).getByText("Proposta")).toBeInTheDocument();
    expect(within(linha).getByText("Ana Souza")).toBeInTheDocument();
    expect(within(linha).getByText(/1\.500,00/)).toBeInTheDocument();
    expect(within(linha).getByText("+1")).toBeInTheDocument();
  });

  it("ordena pelo valor e inverte no segundo clique", async () => {
    const user = userEvent.setup();
    montar([
      lead("a", "Barato", { value_cents: 1000 }),
      lead("b", "Caro", { value_cents: 9000 }),
    ]);
    const nomes = () => screen.getAllByRole("row").slice(1).map((r) => within(r).getAllByRole("button")[0]?.textContent);
    await user.click(screen.getByRole("button", { name: /Valor/ }));
    expect(nomes()).toEqual(["Caro", "Barato"]);
    await user.click(screen.getByRole("button", { name: /Valor/ }));
    expect(nomes()).toEqual(["Barato", "Caro"]);
  });

  it("marcar um negócio e marcar todos avisam a seleção; o nome abre a ficha", async () => {
    const user = userEvent.setup();
    const onSelectionChange = montar([lead("a", "Um"), lead("b", "Dois")]);
    await user.click(screen.getByRole("checkbox", { name: "Selecionar Um" }));
    expect(onSelectionChange).toHaveBeenLastCalledWith(["a"]);
    await user.click(screen.getByRole("checkbox", { name: "Selecionar todos desta página" }));
    expect(onSelectionChange).toHaveBeenLastCalledWith(["a", "b"]);
    await user.click(screen.getByRole("button", { name: "Dois" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Ficha de Dois");
  });
});
