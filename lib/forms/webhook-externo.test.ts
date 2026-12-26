// @vitest-environment node
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("@/lib/audit", () => ({ audit: vi.fn(async () => undefined) }));

import { formularioNovo } from "./definicao";
import type { FormularioParaReceber } from "./receber";
import { entregarWebhookExterno } from "./webhook-externo";

afterEach(() => vi.unstubAllGlobals());

it.each(["http://169.254.169.254/latest/meta-data", "https://127.0.0.1/x", "https://localhost/x"])(
  "não chama endereço interno (%s) e marca a falha no envio",
  async (url) => {
    const chamou = vi.fn();
    vi.stubGlobal("fetch", chamou);
    const gravado: unknown[] = [];
    const q = { select: () => q, update: (m: unknown) => (gravado.push(m), q), eq: () => q, maybeSingle: async () => ({ data: null, error: null }), then: (ok: (r: unknown) => unknown) => Promise.resolve({ data: null, error: null }).then(ok) };
    const form = { id: "f", organization_id: "o", name: "Site", pipeline_id: null, stage_id: null, fields: [], config: formularioNovo().config } as FormularioParaReceber;
    form.config.apos.webhook_url = url;
    await entregarWebhookExterno(
      { from: () => q } as unknown as SupabaseClient, form,
      { captacaoId: "c", desfecho: "contato", contactId: "p", leadId: null, respostas: { a: "b" }, contato: { name: null, email: null, phone_number: null } }, {},
    );
    expect(chamou).not.toHaveBeenCalled();
    expect(gravado).toContainEqual({ external_webhook_status: "falhou" });
  },
);
