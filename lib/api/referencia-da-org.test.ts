import { describe, expect, it } from "vitest";

import { recusaReferenciaDeFora } from "./referencia-da-org";

/** Banco de mentira com uma linha, da empresa A. */
function banco() {
  const linha: Record<string, string> = { id: "lead-1", organization_id: "org-a" };
  return {
    from: () => {
      const filtros: [string, string][] = [];
      const consulta = {
        select: () => consulta,
        eq: (coluna: string, valor: string) => (filtros.push([coluna, valor]), consulta),
        maybeSingle: async () => ({
          data: filtros.every(([c, v]) => linha[c] === v) ? linha : null,
          error: null,
        }),
      };
      return consulta;
    },
  } as never;
}

const conferir = (org: string, id?: string | null) =>
  recusaReferenciaDeFora(
    banco(),
    org,
    [{ tabela: "crm_leads", id, mensagem: "não existe" }],
    "req",
  );

describe("recusaReferenciaDeFora", () => {
  it("passa o id da própria empresa e o id ausente", async () => {
    expect(await conferir("org-a", "lead-1")).toBeNull();
    expect(await conferir("org-a", null)).toBeNull();
    expect(await conferir("org-a")).toBeNull();
  });

  it("recusa o id que só existe em outra empresa", async () => {
    expect((await conferir("org-b", "lead-1"))?.status).toBe(422);
  });
});
