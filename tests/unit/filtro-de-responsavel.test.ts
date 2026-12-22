import { describe, expect, it } from "vitest";

import { podeFiltrarPorResponsavel } from "@/lib/inbox/filtro-de-responsavel";

const EU = "11111111-1111-4111-8111-111111111111";
const OUTRO = "22222222-2222-4222-8222-222222222222";

describe("podeFiltrarPorResponsavel — filtrar a Inbox por OUTRA pessoa é de manager+", () => {
  it.each([undefined, null, "me", "unassigned", EU])("qualquer papel pode filtrar por %s", (valor) => {
    for (const role of ["viewer", "agent", "manager", "admin"]) {
      expect(podeFiltrarPorResponsavel(valor, EU, role)).toBe(true);
    }
  });

  it("viewer e agent NÃO filtram pelo id de outro membro", () => {
    expect(podeFiltrarPorResponsavel(OUTRO, EU, "viewer")).toBe(false);
    expect(podeFiltrarPorResponsavel(OUTRO, EU, "agent")).toBe(false);
    expect(podeFiltrarPorResponsavel(OUTRO, EU, undefined)).toBe(false);
  });

  it("manager, admin e super-admin da plataforma filtram", () => {
    expect(podeFiltrarPorResponsavel(OUTRO, EU, "manager")).toBe(true);
    expect(podeFiltrarPorResponsavel(OUTRO, EU, "admin")).toBe(true);
    expect(podeFiltrarPorResponsavel(OUTRO, EU, "agent", true)).toBe(true);
  });
});
