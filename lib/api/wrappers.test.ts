import { describe, expect, it, vi } from "vitest";

import { logger } from "@/lib/logger";

import { ERRO_INTERNO, fail } from "./wrappers";

const corpo = async (res: Response) =>
  (await res.json()) as { error: { message: string; details?: unknown } };

describe("fail() em erro 5xx", () => {
  it.each([
    'relation "public.crm_leads" does not exist',
    'null value in column "organization_id" violates not-null constraint',
    "new row violates row-level security policy",
    'duplicate key value violates unique constraint "uniq_contacts_org_phone"',
    "invalid input syntax for type uuid",
    "canceling statement due to statement timeout",
    "Could not find the 'x' column of 'contacts' in the schema cache",
    "connect ECONNREFUSED 10.0.0.4:5432",
    "TypeError: fetch failed",
    "JWT expired",
  ])("esconde e registra: %s", async (mensagem) => {
    const log = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    const res = fail("internal_error", mensagem, 500, {
      requestId: "req-1",
      details: { causa: mensagem, apagadas: 2 },
    });
    const { error } = await corpo(res);
    expect(error.message).toBe(ERRO_INTERNO);
    expect(error.details, "as contagens da rota ficam").toEqual({
      causa: ERRO_INTERNO,
      apagadas: 2,
    });
    expect(res.headers.get("X-Request-Id")).toBe("req-1");
    expect(log).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ requestId: "req-1", mensagem }),
    );
    log.mockRestore();
  });

  it("mantém o texto que o time escreveu, e nunca mexe em 4xx", async () => {
    const nosso = "Não foi possível abrir a conversa. Tente novamente.";
    expect((await corpo(fail("internal_error", nosso, 500))).error.message).toBe(nosso);
    const de400 = "column is required";
    expect(
      (await corpo(fail("validation_failed", de400, 422, { details: { a: 1 } }))).error,
    ).toMatchObject({
      message: de400,
      details: { a: 1 },
    });
  });
});
