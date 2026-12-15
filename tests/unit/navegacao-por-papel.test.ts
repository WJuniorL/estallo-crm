// Quem não pode usar uma tela não vê o caminho até ela. O papel mínimo do menu
// acompanha o que a API (ou a página) da tela exige.
import { describe, expect, it } from "vitest";

import { permitidos } from "@/lib/navigation/interface";

const veem = (role: "viewer" | "agent" | "manager") => permitidos(false, role).map((d) => d.href as string);

describe("telas por papel", () => {
  it("Equipe e Campanhas só de gerente para cima", () => {
    for (const href of ["/app/team", "/app/campaigns"]) {
      expect(veem("agent")).not.toContain(href);
      expect(veem("manager")).toContain(href);
    }
  });

  it("o somente leitura não vê o que as rotas recusam a ele", () => {
    for (const href of ["/app/templates", "/app/radar", "/app/dashboard", "/app/metrics", "/app/ai/inbox", "/app/ai/proposals"]) {
      expect(veem("viewer")).not.toContain(href);
      expect(veem("agent")).toContain(href);
    }
  });
});
