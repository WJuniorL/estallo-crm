import { describe, expect, it } from "vitest";

import { fraseDoMotivo } from "@/lib/escalacao/passagem";
import { prepararRegistroDaTarefa } from "@/lib/tarefas/criar-tarefa";

describe("tarefa sem responsável, com hora marcada", () => {
  it("vence no dia local às 19h, sem dono", () => {
    const r = prepararRegistroDaTarefa(
      {
        organizationId: "org",
        titulo: "Avaliar aparelho",
        venceEmDias: 0,
        venceAs: { hora: "19:00", fuso: "America/Recife" },
        atribuirA: "ninguem",
        prioridade: "medium",
        origem: "teste",
      },
      { lead: { id: "l", owner_user_id: "u" }, contact: null },
      // 23h30 em Recife já é o dia seguinte em UTC
      new Date("2026-12-15T02:30:00Z"),
    );
    expect(r).toMatchObject({
      ok: true,
      registro: { assigned_to: null, due_date: "2026-12-14T22:00:00.000Z" },
    });
  });
});

describe("motivo da passagem", () => {
  it("não atribui ao cliente a transferência feita pelo modelo", () => {
    expect(fraseDoMotivo("requested_human", "ferramenta_do_modelo")).toBe(
      "O assistente passou a conversa para a equipe",
    );
    expect(fraseDoMotivo("requested_human")).toBe("O cliente pediu para falar com uma pessoa");
  });
});
