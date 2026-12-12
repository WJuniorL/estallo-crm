/**
 * A RAIA LENTA: o dreno comum é sequencial, e uma resposta do Otis (até 90 s de
 * modelo) não pode segurar as mensagens de cliente atrás dela.
 */
import { describe, expect, it, vi } from "vitest";

import { assistenteOtisHandler } from "@/lib/otis/assistente.handler";

import { registerHandler, type EventRow, type HandlerResult } from "./dispatcher";
import { drainEventLog } from "./drain";

// O "modelo" que nunca responde.
const modelo = vi.fn(() => new Promise<HandlerResult>(() => {}));
const cliente = vi.fn(async (): Promise<HandlerResult> => ({ consumer_key: "t-cliente", status: "ok" }));
registerHandler({ key: "t-otis", events: ["t.pergunta"], naOrgParada: "pula", raia: "lenta", handle: modelo });
registerHandler({ key: "t-cliente", events: ["t.mensagem"], naOrgParada: "roda", handle: cliente });

const linha = (event_type: string) =>
  ({ id: event_type, organization_id: "o", event_type, payload: {}, metadata: {}, consumed_by: [], attempts: 0 }) as unknown as EventRow;

/** Fila com a pergunta ao Otis NA FRENTE da mensagem do cliente. */
function fila() {
  const linhas = [linha("t.pergunta"), linha("t.mensagem")];
  return {
    from: (tabela: string) => {
      let tipos: string[] | null = null;
      let ehUpdate = false;
      let presos = false;
      const q: Record<string, unknown> = {
        select: () => q,
        update: () => ((ehUpdate = true), q),
        eq: (c: string, v: unknown) => ((presos ||= c === "status" && v === "processing"), q),
        lt: () => q,
        or: () => q,
        in: (c: string, v: string[]) => (c === "event_type" && (tipos = v), q),
        order: () => q,
        limit: () => q,
        then: (r: (v: unknown) => void) => {
          if (ehUpdate) return r({ data: [{ consumed_by: [], attempts: 0 }], error: null });
          if (tabela === "organizations") return r({ data: [{ id: "o", status: "active" }], error: null });
          return r({ data: presos ? [] : linhas.filter((l) => tipos?.includes(l.event_type)), error: null });
        },
        maybeSingle: async () => ({ data: { consumed_by: [], attempts: 0 }, error: null }),
      };
      return q;
    },
  } as never;
}

describe("raia lenta do event_log", () => {
  it("o assistente Otis está nela", () => {
    expect(assistenteOtisHandler.raia).toBe("lenta");
  });

  it("o dreno comum retorna sem esperar o modelo e atende o cliente", async () => {
    const resumo = await drainEventLog(fila());
    expect(cliente).toHaveBeenCalledOnce();
    expect(modelo).not.toHaveBeenCalled();
    expect(resumo.scanned).toBe(1);
  });

  it("o dreno da raia lenta pega só a pergunta", async () => {
    cliente.mockClear();
    void drainEventLog(fila(), { raia: "lenta" });
    await vi.waitFor(() => expect(modelo).toHaveBeenCalledOnce());
    expect(cliente).not.toHaveBeenCalled();
  });
});
