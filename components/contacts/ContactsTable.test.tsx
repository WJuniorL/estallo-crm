import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ContactsTable } from "./ContactsTable";
import type { Contact } from "@/lib/types/contacts";

// O seletor de tags lê o cadastro de etiquetas da organização; aqui ele vem vazio.
vi.mock("@/components/tags/CoresDasEtiquetas", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useEtiquetasDaEntidade: () => [],
}));

// Issue #2715 — a linha ganha o atalho de edição: presença e ordem dos ícones,
// e abertura do MESMO diálogo da ficha (EditContactDialog) pré-preenchido.

vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/hooks/auth/AuthProvider", () => ({
  useActiveOrg: () => ({ country: "BR", cliente_pela_agenda: false }),
}));
vi.mock("@/components/channels/SeletorDeCanalParaConversa", () => ({
  useConversaNovaComEscolhaDeCanal: () => ({
    iniciarConversa: vi.fn(),
    abrindo: false,
    seletor: null,
  }),
}));
vi.mock("@/hooks/contacts/useDeleteContact", () => ({
  useDeleteContact: () => ({ mutateAsync: vi.fn(), isPending: false }),
  mensagemDeBloqueioPorVinculo: vi.fn(() => "mensagem de bloqueio"),
}));
vi.mock("@/lib/api/client", () => ({
  apiClient: {
    get: vi.fn().mockResolvedValue({ vinculos: 0, agendamentos: 0 }),
    patch: vi.fn().mockResolvedValue({}),
    post: vi.fn().mockResolvedValue({}),
    delete: vi.fn().mockResolvedValue({}),
  },
}));

const contato: Contact = {
  id: "00000000-0000-4000-8000-000000000001",
  organization_id: "00000000-0000-4000-8000-000000000002",
  name: "Web Speed",
  display_name: null,
  email: null,
  email_normalized: null,
  phone_number: "+5519936197571",
  cpf_hash: null,
  birthdate: null,
  is_blocked: false,
  blocked_reason: null,
  is_personal: false,
  is_anonymized: false,
  anonymized_at: null,
  is_merged_into: null,
  merged_at: null,
  consent: {},
  tags: ["cliente"],
  source: "manual",
  source_metadata: {},
  custom_fields: {},
  created_at: "2026-10-01T12:00:00.000Z",
  updated_at: "2026-10-01T12:00:00.000Z",
  last_activity_at: "2026-10-10T19:00:00.000Z",
  first_service_at: null,
  won_total_cents: 0,
  won_avg_cents: null,
  last_won_at: null,
};

function renderTabela(contacts: Contact[] = [contato]) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <ContactsTable contacts={contacts} orderBy="display_name" orderDir="asc" onSort={() => {}} />
    </QueryClientProvider>,
  );
}

function linhaDoContato() {
  const nome = screen.getByText("Web Speed");
  return nome.closest("tr") as HTMLElement;
}

async function abrirMenu(user: ReturnType<typeof userEvent.setup>) {
  await user.click(within(linhaDoContato()).getByRole("button", { name: "Ações Web Speed" }));
}

describe("ContactsTable — atalho de edição na linha (issue #2715)", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => cleanup());

  it("agrupa conversa, edição e exclusão num menu \"⋯\" nomeado pelo contato", async () => {
    const user = userEvent.setup();
    renderTabela();
    const gatilhos = within(linhaDoContato()).getAllByRole("button");
    expect(gatilhos).toHaveLength(1);
    const gatilho = gatilhos[0]!;
    expect(gatilho.getAttribute("aria-label")).toBe("Ações Web Speed");
    await user.click(gatilho);
    const itens = (await screen.findAllByRole("menuitem")).map((i) => i.getAttribute("aria-label"));
    expect(itens).toHaveLength(3);
    expect(itens[0]).toMatch(/conversa/i);
    expect(itens[1]).toBe("Editar contato Web Speed");
    expect(itens[2]).toBe("Excluir contato Web Speed");
  });

  it("abre o EditContactDialog pré-preenchido com a linha", async () => {
    const user = userEvent.setup();
    renderTabela();
    await abrirMenu(user);
    await user.click(await screen.findByRole("menuitem", { name: "Editar contato Web Speed" }));
    // O mesmo diálogo da ficha: título e campo de nome já com o valor da linha.
    expect(await screen.findByText("Editar contato")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Web Speed")).toBeInTheDocument();
  });

  it("fechar zera o state e o lápis reabre de novo", async () => {
    const user = userEvent.setup();
    renderTabela();
    const botaoEditar = async () => {
      await abrirMenu(user);
      await user.click(await screen.findByRole("menuitem", { name: "Editar contato Web Speed" }));
    };
    await botaoEditar();
    await screen.findByText("Editar contato");
    await user.keyboard("{Escape}");
    await waitFor(() =>
      expect(screen.queryByText("Editar contato")).not.toBeInTheDocument(),
    );
    await botaoEditar();
    expect(await screen.findByText("Editar contato")).toBeInTheDocument();
  });

  it("contato anonimizado não ganha \"Editar\", como na ficha; a linha comum segue tendo", async () => {
    const user = userEvent.setup();
    const anonimizado: Contact = {
      ...contato,
      id: "00000000-0000-4000-8000-000000000003",
      name: "Cliente Anonimizado #7",
      phone_number: null,
      is_anonymized: true,
      anonymized_at: "2026-10-02T12:00:00.000Z",
    };
    renderTabela([contato, anonimizado]);
    const linhaAnon = screen.getByText("Cliente Anonimizado #7").closest("tr") as HTMLElement;
    await user.click(within(linhaAnon).getByRole("button", { name: /^Ações/ }));
    expect(await screen.findByRole("menuitem", { name: /Excluir contato/ })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: /Editar contato/ })).toBeNull();
    await user.keyboard("{Escape}");
    await abrirMenu(user);
    expect(await screen.findByRole("menuitem", { name: "Editar contato Web Speed" })).toBeInTheDocument();
  });
});

describe("ContactsTable — ganhos do contato", () => {
  afterEach(() => cleanup());

  it("mostra valor já gasto, ticket médio e último ganho (e '—' para quem nunca ganhou)", () => {
    const comGanho: Contact = {
      ...contato,
      id: "00000000-0000-4000-8000-000000000010",
      name: "Cliente Fiel",
      won_total_cents: 150000,
      won_avg_cents: 75000,
      last_won_at: new Date().toISOString(),
    };
    renderTabela([comGanho, contato]);
    const fiel = screen.getByText("Cliente Fiel").closest("tr") as HTMLElement;
    expect(within(fiel).getByText(/1\.500,00/)).toBeInTheDocument();
    expect(within(fiel).getByText(/750,00/)).toBeInTheDocument();
    expect(within(fiel).getByText("hoje")).toBeInTheDocument();
    const quemNuncaGanhou = within(linhaDoContato()).getAllByText("—");
    // ticket médio e último ganho (e o e-mail, ausente)
    expect(quemNuncaGanhou.length).toBeGreaterThanOrEqual(2);
  });

  it("não há mais colunas de Status nem de Última atividade, e e-mail e telefone não ordenam", () => {
    renderTabela();
    expect(screen.queryByRole("columnheader", { name: /Status/ })).toBeNull();
    expect(screen.queryByRole("columnheader", { name: /Última atividade/ })).toBeNull();
    expect(screen.getByRole("columnheader", { name: "Email" }).querySelector("button")).toBeNull();
    expect(screen.getByRole("columnheader", { name: "Telefone" }).querySelector("button")).toBeNull();
    for (const nome of ["Nome", "Valor já gasto", "Ticket médio", "Último ganho"]) {
      expect(screen.getByRole("columnheader", { name: new RegExp(nome) }).querySelector("button")).not.toBeNull();
    }
  });

  it("colunas de largura fixa: nome e e-mail longos cortam com reticências em vez de esticar a coluna", () => {
    const longo: Contact = {
      ...contato,
      id: "00000000-0000-4000-8000-000000000011",
      name: "Maria Fernanda de Albuquerque Cavalcanti",
      email: "maria.fernanda.albuquerque.cavalcanti@clinicapraticabiomed.com.br",
    };
    renderTabela([longo]);
    expect(screen.getByRole("table").className).toContain("table-fixed");
    expect(screen.getByRole("link", { name: longo.name! }).className).toContain("truncate");
    expect(screen.getByText(longo.email!).className).toContain("truncate");
  });
});
