import { describe, it, expect, vi } from "vitest";
import { withAgendaEffect } from "@/lib/agenda/efeito";
import { StaleServiceBoundaryError } from "@/lib/atendimento/fronteira";
import { resultadoDoEnvioDoFollowup } from "@/lib/agent-engine/edge/crm/send-ledger";
describe("última borda de efeito do follow-up", () => {
  it("jobId persistido chega à guarda final antes de qualquer transporte", async () => {
    const query = vi.fn(async () => ({ rows: [{ current: false }] }));
    const transport = vi.fn();
    await expect(
      withAgendaEffect(
        { query } as never,
        { organizationId: "org", contactId: "c", jobId: "old-job", jobClaim:{worker_id:"worker",acquired_at:"2026-09-06T10:00:00.123456Z"} },
        transport,
      ),
    ).rejects.toBeInstanceOf(StaleServiceBoundaryError);
    expect(query).toHaveBeenCalledWith("select fn_followup_claim_current($1,$2,$3,$4) as current", [
      "org",
      "old-job",
      "worker",
      "2026-09-06T10:00:00.123456Z",
    ]);
    expect(transport).not.toHaveBeenCalled();
  });
  it.each([{ rows: [] }, { rows: [{ status: "vetoed" }] }])(
    "sem envio ou veto tem desfecho terminal, sem repetir o turno",
    async ({ rows }) => {
      const result = await resultadoDoEnvioDoFollowup(
        { query: vi.fn(async () => ({ rows })) } as never,
        "org",
        "job",
      );
      expect(result.kind).toBe("skipped");
    },
  );
  it.each(["queued", "failed", "requested"])("%s não autoriza callback sent", async (status) => {
    await expect(
      resultadoDoEnvioDoFollowup(
        { query: vi.fn(async () => ({ rows: [{ status }] })) } as never,
        "org",
        "job",
      ),
    ).rejects.toThrow("followup_message_not_sent");
  });
  it("somente recibos aceitos permitem sent", async () => {
    expect(
      await resultadoDoEnvioDoFollowup(
        { query: vi.fn(async () => ({ rows: [{ status: "accepted" }] })) } as never,
        "org",
        "job",
      ),
    ).toEqual({ kind: "sent" });
  });
});
