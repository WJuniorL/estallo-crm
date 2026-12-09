import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TarefasPendentesDoContato } from "@/components/inbox/TarefasPendentesDoContato";
import type { Tarefa } from "@/lib/tarefas/tipos";

/**
 * "Tarefas pendentes" no painel do Inbox: o card que substituiu "Demandas
 * abertas". Prende três coisas: a consulta pede as tarefas do contato E dos
 * negócios dele; só o que pede ação aparece; e a tarefa concluída sai da lista
 * assim que o cache diz `done` (o hook é otimista), sem recarregar.
 */

const EU = "u-eu";

const hook = vi.hoisted(() => ({
  tarefas: [] as Tarefa[],
  chamadas: [] as unknown[][],
  alternarConcluida: vi.fn(async () => ({})),
  apagarTarefa: vi.fn(async () => ({})),
  editarTarefa: vi.fn(async () => ({})),
}));

vi.mock("@/hooks/tasks/useTasks", () => ({
  useTasks: (...args: unknown[]) => {
    hook.chamadas.push(args);
    return {
      tarefas: hook.tarefas,
      carregando: false,
      falhou: false,
      recarregar: vi.fn(),
      criarTarefa: vi.fn(),
      editarTarefa: hook.editarTarefa,
      apagarTarefa: hook.apagarTarefa,
      alternarConcluida: hook.alternarConcluida,
    };
  },
}));
vi.mock("@/hooks/i18n/useT", () => ({ useT: () => (texto: string) => texto }));
vi.mock("@/hooks/i18n/useLocaleDeData", () => ({ useTagDeIdioma: () => "pt-BR" }));
vi.mock("@/hooks/inbox/useAssignableMembers", () => ({
  useAssignableMembers: () => ({ isSuccess: true, data: [{ user_id: "u-ana", role: "agent", full_name: "Ana" }] }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...resto }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...resto}>
      {children}
    </a>
  ),
}));

function tarefa(resto: Partial<Tarefa>): Tarefa {
  return {
    id: "t-1",
    organization_id: "org-1",
    title: "Tarefa",
    description: null,
    due_date: null,
    priority: "medium",
    status: "pending",
    lead_id: null,
    contact_id: "c-1",
    assigned_to: null,
    created_by: EU,
    created_at: "2026-12-01T12:00:00Z",
    updated_at: "2026-12-01T12:00:00Z",
    ...resto,
  };
}

beforeEach(() => {
  hook.tarefas = [];
  hook.chamadas = [];
  vi.clearAllMocks();
});

const abrirLead = vi.fn((_id: string) => true);

describe("TarefasPendentesDoContato", () => {
  it("pede as tarefas do contato e dos negócios dele, só as abertas", () => {
    render(<TarefasPendentesDoContato contactId="c-1" usuarioId={EU} podeEditar onAbrirLead={abrirLead} />);
    expect(hook.chamadas.at(-1)).toEqual([{ do_contato: "c-1", aberto: true }]);
  });

  it("mostra as pendentes de negócios diferentes, com negócio e responsável, e esconde as encerradas", () => {
    hook.tarefas = [
      tarefa({ id: "t-a", title: "Enviar proposta", lead_id: "l-1", contact_id: null, lead: { id: "l-1", title: "Plano anual" }, assigned_to: "u-ana" }),
      tarefa({ id: "t-b", title: "Confirmar visita", lead_id: "l-2", contact_id: null, lead: { id: "l-2", title: "Consulta" }, assigned_to: EU }),
      tarefa({ id: "t-c", title: "Já feita", status: "done" }),
      tarefa({ id: "t-d", title: "Desistida", status: "cancelled" }),
    ];
    render(<TarefasPendentesDoContato contactId="c-1" usuarioId={EU} podeEditar onAbrirLead={abrirLead} />);

    expect(screen.getByText("Enviar proposta")).toBeTruthy();
    expect(screen.getByText("Confirmar visita")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Plano anual/ }).getAttribute("href")).toBe("/app/leads/l-1");
    expect(screen.getByText("Ana")).toBeTruthy();
    expect(screen.getByText("Eu")).toBeTruthy();
    expect(screen.queryByText("Já feita")).toBeNull();
    expect(screen.queryByText("Desistida")).toBeNull();
  });

  it("concluir chama a mutação e a tarefa some assim que o cache diz done", async () => {
    hook.tarefas = [tarefa({ id: "t-a", title: "Ligar amanhã" })];
    const { rerender } = render(<TarefasPendentesDoContato contactId="c-1" usuarioId={EU} podeEditar onAbrirLead={abrirLead} />);

    await userEvent.click(screen.getByTestId("inbox-tarefa-concluir-t-a"));
    expect(hook.alternarConcluida).toHaveBeenCalledWith(expect.objectContaining({ id: "t-a" }));

    hook.tarefas = [tarefa({ id: "t-a", title: "Ligar amanhã", status: "done" })];
    rerender(<TarefasPendentesDoContato contactId="c-1" usuarioId={EU} podeEditar onAbrirLead={abrirLead} />);
    expect(screen.queryByText("Ligar amanhã")).toBeNull();
    expect(screen.getByText("Nenhuma tarefa pendente.")).toBeTruthy();
  });

  it("apagar pede confirmação em dois toques", async () => {
    hook.tarefas = [tarefa({ id: "t-a", title: "Ligar amanhã" })];
    render(<TarefasPendentesDoContato contactId="c-1" usuarioId={EU} podeEditar onAbrirLead={abrirLead} />);

    await userEvent.click(screen.getByRole("button", { name: "Apagar a tarefa" }));
    expect(hook.apagarTarefa).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    expect(hook.apagarTarefa).toHaveBeenCalledWith("t-a");
  });

  it("sem permissão de escrita, não há botões de ação", () => {
    hook.tarefas = [tarefa({ id: "t-a", title: "Ligar amanhã" })];
    render(<TarefasPendentesDoContato contactId="c-1" usuarioId={EU} podeEditar={false} onAbrirLead={abrirLead} />);
    expect(screen.getByText("Ligar amanhã")).toBeTruthy();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByRole("button", { name: "Editar a tarefa" })).toBeNull();
  });
  it("o negócio da tarefa abre o card ali mesmo, sem sair do Inbox", async () => {
    hook.tarefas = [
      tarefa({ id: "t-a", title: "Enviar proposta", lead_id: "l-1", contact_id: null, lead: { id: "l-1", title: "Plano anual" } }),
    ];
    render(<TarefasPendentesDoContato contactId="c-1" usuarioId={EU} podeEditar onAbrirLead={abrirLead} />);
    const link = screen.getByTestId("inbox-tarefa-lead-t-a");
    const evento = new MouseEvent("click", { bubbles: true, cancelable: true });
    link.dispatchEvent(evento);
    expect(abrirLead).toHaveBeenCalledWith("l-1");
    expect(evento.defaultPrevented).toBe(true);
  });
});
