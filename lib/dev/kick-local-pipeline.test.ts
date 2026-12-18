import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

vi.mock("@/lib/event-log/drain", () => ({
  drainEventLog: vi.fn(async () => ({ drained: 0 })),
}));
vi.mock("@/lib/event-log/register-handlers", () => ({
  ensureHandlersRegistered: vi.fn(),
}));

import { drenarEventosDoInbound, kickLocalPipeline } from "@/lib/dev/kick-local-pipeline";
import { env } from "@/lib/env";
import { drainEventLog } from "@/lib/event-log/drain";

describe("kickLocalPipeline", () => {
  it("não propaga erro do dreno (contrato: nunca 5xx no webhook)", async () => {
    vi.mocked(drainEventLog).mockRejectedValueOnce(new Error("boom do mock"));
    await expect(kickLocalPipeline({} as unknown as SupabaseClient)).resolves.toBeUndefined();
  });
});

describe("drenarEventosDoInbound — o webhook não drena a fila de todo mundo quando há worker", () => {
  const ENV_ORIGINAL = env.EVENT_LOG_WORKER_DRAINS;
  const adminQueFalha = {
    from: () => {
      throw new Error("sem banco neste teste");
    },
  } as unknown as SupabaseClient;
  const INBOUND = { organizationId: "org-1", contactId: "contato-1", messageId: "msg-1", texto: "oi" };

  beforeEach(() => {
    vi.mocked(drainEventLog).mockClear();
  });
  afterEach(() => {
    env.EVENT_LOG_WORKER_DRAINS = ENV_ORIGINAL;
  });

  it("com worker drenando, o webhook não drena nada: o worker alcança o evento", async () => {
    env.EVENT_LOG_WORKER_DRAINS = "true";
    await drenarEventosDoInbound(adminQueFalha, INBOUND);

    expect(drainEventLog).not.toHaveBeenCalled();
  });

  it("sem worker (variável vazia), o dreno continua global — o comportamento de antes", async () => {
    env.EVENT_LOG_WORKER_DRAINS = "";
    await drenarEventosDoInbound(adminQueFalha, INBOUND);

    expect(drainEventLog).toHaveBeenCalledTimes(1);
    expect(vi.mocked(drainEventLog).mock.calls[0]).toEqual([adminQueFalha]);
  });

  it("`false` explícito no .env também volta ao dreno global", async () => {
    env.EVENT_LOG_WORKER_DRAINS = "false";
    await drenarEventosDoInbound(adminQueFalha, INBOUND);

    expect(vi.mocked(drainEventLog).mock.calls[0]).toEqual([adminQueFalha]);
  });

  it("sem mensagem (captação) não há organização para escopar: segue global", async () => {
    env.EVENT_LOG_WORKER_DRAINS = "true";
    await drenarEventosDoInbound(adminQueFalha);

    expect(vi.mocked(drainEventLog).mock.calls[0]).toEqual([adminQueFalha]);
  });
});
