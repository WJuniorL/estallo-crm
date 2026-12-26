// @vitest-environment node
/** A porta pública do formulário: o que ela recusa antes de tocar em contato e lead. */
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  receber: vi.fn(),
  linha: null as Record<string, unknown> | null,
  acesso: "liberado",
  permitido: true,
}));
vi.mock("next/server", async (o) => ({ ...(await o<object>()), after: (f: () => unknown) => void f() }));
vi.mock("@/lib/cobranca/acesso-da-assinatura-db", () => ({ consultarAcessoDaAssinatura: async () => ({ tipo: h.acesso }) }));
vi.mock("@/lib/ai/dispatcher/rate-limit", () => ({ checkRateLimit: async () => ({ allowed: h.permitido }) }));
vi.mock("@/lib/dev/kick-local-pipeline", () => ({ kickLocalPipeline: async () => undefined }));
vi.mock("@/lib/forms/receber", () => ({ receberEnvio: h.receber }));
vi.mock("@/lib/forms/webhook-externo", () => ({ entregarWebhookExterno: async () => undefined }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => {
    const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: h.linha, error: null }) };
    return { from: () => q };
  },
}));

import { POST } from "@/app/api/v1/public/forms/[token]/route";
import { formularioNovo } from "@/lib/forms/definicao";

const BOM = { nome: "Ana", email: "ana@exemplo.com", telefone: "+5511988887777" };

async function enviar(respostas: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  const res = await POST(
    new NextRequest("http://localhost/api/v1/public/forms/tok", {
      method: "POST",
      body: JSON.stringify({ envio_id: "99999999-9999-4999-8999-999999999999", respostas, ...extra }),
    }),
    { params: Promise.resolve({ token: "tok" }) },
  );
  return { status: res.status, corpo: await res.json() };
}

beforeEach(() => {
  const novo = formularioNovo();
  h.linha = {
    id: "form-1", organization_id: "org-do-token", name: "Site", is_active: true,
    default_pipeline_id: null, default_stage_id: null, form_fields: novo.fields, form_config: novo.config,
  };
  h.acesso = "liberado";
  h.permitido = true;
  h.receber.mockReset().mockResolvedValue({ captacaoId: "c", respostas: {} });
});

describe("POST /api/v1/public/forms/[token]", () => {
  it("aceita, e a empresa vem do token mesmo que o corpo diga outra", async () => {
    const r = await enviar(BOM, { organization_id: "org-invasora", utm: { utm_source: "g", segredo: "x" } });
    expect(r.status).toBe(200);
    expect(h.receber.mock.calls[0]![1]).toMatchObject({ organization_id: "org-do-token" });
    expect(h.receber.mock.calls[0]![2]).toMatchObject({ valores: BOM, utm: { utm_source: "g" } });
  });

  it.each([
    ["pausado", () => void (h.linha!.is_active = false)],
    ["apagado", () => void (h.linha = null)],
    ["com o plano expirado", () => void (h.acesso = "somente_leitura")],
  ])("formulário %s não recebe", async (_nome, preparar) => {
    preparar();
    const r = await enviar(BOM);
    expect(r.status).toBe(404);
    expect(r.corpo.error).toMatchObject({ code: "form_closed", message: "Este formulário não está recebendo respostas." });
    expect(h.receber).not.toHaveBeenCalled();
  });

  it("campo inválido volta com a mensagem embaixo do campo certo", async () => {
    const r = await enviar({ ...BOM, email: "ana@" });
    expect(r.status).toBe(422);
    expect(Object.keys(r.corpo.error.details.campos)).toEqual(["email"]);
    expect(h.receber).not.toHaveBeenCalled();
  });

  it("telefone e e-mail opcionais e vazios: pede um dos dois", async () => {
    h.linha!.form_fields = formularioNovo().fields.map((c) => ({ ...c, required: false }));
    const r = await enviar({ nome: "Ana" });
    expect(r.status).toBe(422);
    expect(r.corpo.error.message).toMatch(/telefone ou o e-mail/);
  });

  it("robô que preenche o campo-isca acha que deu certo, e nada é gravado", async () => {
    expect((await enviar(BOM, { site: "http://spam" })).status).toBe(200);
    expect(h.receber).not.toHaveBeenCalled();
  });

  it("muitas tentativas: 429", async () => {
    h.permitido = false;
    expect((await enviar(BOM)).status).toBe(429);
  });
});
