import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { expect, it, vi } from "vitest";

import { applyFilters, type LeadFilters } from "@/lib/kanban/filters";
import type { Lead } from "@/lib/types/leads";

vi.mock("@/hooks/i18n/useT", () => ({ useT: () => (s: string) => s }));
vi.mock("@/hooks/auth/AuthProvider", () => ({ useUser: () => ({ id: "u-1" }) }));
vi.mock("@/hooks/inbox/useAssignableMembers", () => ({ useAssignableMembers: () => ({ data: [] }) }));
vi.mock("@/hooks/kanban/useAssignableAgents", () => ({ useAssignableAgents: () => ({ data: [] }) }));
vi.mock("@/hooks/leads/useProdutosDoNegocio", () => ({ useCatalogoDeProdutos: () => ({ data: [] }) }));

const { FilterBar } = await import("./FilterBar");

const lead = (id: string, status: string, lost_reason: string | null) =>
  ({ id, title: id, status, lost_reason, tags: [], produtos_ids: [] }) as unknown as Lead;
const LEADS = [
  lead("aberto", "open", null),
  lead("caro", "lost", "price"),
  lead("sumiu", "lost", "Não respondeu"),
];

function Arnes({ inicial }: { inicial: LeadFilters }) {
  const [f, setF] = useState(inicial);
  return (
    <>
      <FilterBar filters={f} onChange={setF} leads={LEADS} />
      <output data-testid="quadro">{applyFilters(LEADS, f).map((l) => l.id).join(",")}</output>
    </>
  );
}

it("sem mexer no Status, filtra pelo motivo da perda", async () => {
  const user = userEvent.setup();
  render(<Arnes inicial={{ status: "all" }} />);
  await user.click(screen.getByTestId("botao-filtros"));
  await user.click(screen.getByTestId("filtro-motivo-da-perda"));
  await user.click(await screen.findByRole("menuitem", { name: "Não respondeu" }));
  expect(screen.getByTestId("quadro").textContent).toBe("sumiu");
});

it("com Status em Abertos, escolher o motivo passa para Perdidos, e voltar a Abertos solta o motivo", async () => {
  const user = userEvent.setup();
  render(<Arnes inicial={{ status: "open" }} />);
  await user.click(screen.getByTestId("botao-filtros"));
  await user.click(screen.getByTestId("filtro-motivo-da-perda"));
  await user.click(await screen.findByRole("menuitem", { name: "Preço" }));
  expect(screen.getByTestId("quadro").textContent).toBe("caro");

  await user.click(screen.getByRole("button", { name: /^Status/ }));
  await user.click(await screen.findByRole("menuitem", { name: "Abertos" }));
  expect(screen.getByTestId("quadro").textContent).toBe("aberto");
});
