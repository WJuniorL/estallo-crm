import { beforeEach, describe, expect, it, vi } from "vitest";

import type { EventRow } from "@/lib/event-log/dispatcher";

const gravadas: Record<string, unknown>[] = [];
let dono: string | null = "u1";

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (tabela: string) => {
      const q: Record<string, unknown> = {
        select: () => q,
        eq: () => q,
        update: () => q,
        maybeSingle: async () => ({
          data:
            tabela === "conversations"
              ? { contact_id: "c", channel_session_id: "s", otis_user_id: dono, unread_count_for_assignee: 0 }
              : { id: "m1" },
          error: null,
        }),
        insert: async (linha: Record<string, unknown>) => {
          if (gravadas.some((g) => g.external_id === linha.external_id)) return { error: { code: "23505" } };
          gravadas.push(linha);
          return { error: null };
        },
        then: (r: (v: unknown) => void) => r({ error: null }),
      };
      return q;
    },
  }),
}));

import { otisAdapter } from "@/lib/channels/adapters/otis";

import { assistenteOtisHandler } from "./assistente.handler";
import { conversaDoOtisDeOutro } from "./conversa";

const evento = { organization_id: "o", payload: { message_id: "m1", conversation_id: "conv" } } as unknown as EventRow;

describe("o assistente responde uma vez", () => {
  beforeEach(() => {
    gravadas.length = 0;
    dono = "u1";
  });

  it("grava a resposta como recebida, e o evento repetido não responde de novo", async () => {
    expect((await assistenteOtisHandler.handle(evento)).status).toBe("ok");
    expect((await assistenteOtisHandler.handle(evento)).detail).toBe("ja_respondida");
    expect(gravadas).toHaveLength(1);
    expect(gravadas[0]).toMatchObject({ direction: "inbound", external_id: "otis-resposta:m1" });
  });

  it("evento apontando para conversa comum não escreve nada", async () => {
    dono = null;
    expect((await assistenteOtisHandler.handle(evento)).status).toBe("skipped");
    expect(gravadas).toHaveLength(0);
  });
});

describe("o canal e o dono", () => {
  it("enviar não fala com ninguém", async () => {
    const rede = vi.spyOn(globalThis, "fetch");
    await expect(otisAdapter.send({} as never)).resolves.toEqual({ externalId: null });
    expect(rede).not.toHaveBeenCalled();
    rede.mockRestore();
  });

  it("só o próprio usuário passa; token, IA e colega não", () => {
    expect(conversaDoOtisDeOutro("u1", { type: "user", id: "u1" } as never)).toBe(false);
    expect(conversaDoOtisDeOutro("u1", { type: "user", id: "u2" } as never)).toBe(true);
    expect(conversaDoOtisDeOutro("u1", { type: "api_token", id: "u1" } as never)).toBe(true);
    expect(conversaDoOtisDeOutro("u1", { type: "ai_agent", id: "a" } as never)).toBe(true);
    expect(conversaDoOtisDeOutro(null, { type: "ai_agent", id: "a" } as never)).toBe(false);
  });
});
