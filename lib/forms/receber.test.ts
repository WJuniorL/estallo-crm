/**
 * O envio público vira contato, lead e histórico, sem nunca sobrescrever um cadastro.
 *
 * O banco é um dublê em memória que respeita os filtros; a criação e a edição de lead e contato são
 * espiãs, porque têm testes próprios. O caminho inteiro contra o banco real está em
 * `tests/e2e/forms.spec.ts`.
 *
 *     pnpm vitest run lib/forms/receber.test.ts
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ criarLead: vi.fn(), alterarLead: vi.fn(), alterarContato: vi.fn() }));
vi.mock("@/lib/audit", () => ({ audit: vi.fn(async () => undefined) }));
vi.mock("@/app/api/v1/leads/_handler", () => ({ createLeadHandler: h.criarLead, updateLeadHandler: h.alterarLead }));
vi.mock("@/app/api/v1/contacts/_handler", () => ({ patchContactHandler: h.alterarContato }));
vi.mock("@/lib/channels/contato-por-telefone", () => ({
  encontrarContatoPorTelefoneComNome: async (_a: unknown, org: string, tel: string) =>
    banco.contacts!.find((c) => c.organization_id === org && c.phone_number === tel) ?? null,
}));

import { ApiError } from "@/lib/api/types";
import { campoNovo, formularioNovo, type CampoDoForm, type ValorDaResposta } from "./definicao";
import { receberEnvio, type FormularioParaReceber } from "./receber";

const ORG = "org-a";
type Linha = Record<string, unknown>;
let banco: Record<string, Linha[]>;
let eventos: Linha[];

const admin = {
  from(tabela: string) {
    const linhas = (banco[tabela] ??= []);
    const filtros: Array<(l: Linha) => boolean> = [];
    let novas: Linha[] | null = null;
    let mudanca: Linha | null = null;
    const achadas = () => novas ?? linhas.filter((l) => filtros.every((f) => f(l)));
    const executar = () => {
      if (mudanca) achadas().forEach((l) => Object.assign(l, mudanca));
      return { data: achadas(), error: null };
    };
    const q = {
      select: () => q, order: () => q, limit: () => q,
      eq: (c: string, v: unknown) => (filtros.push((l) => l[c] === v), q),
      is: (c: string, v: unknown) => (filtros.push((l) => (l[c] ?? null) === v), q),
      insert: (l: Linha) => (linhas.push((novas = [{ id: `${tabela}-${linhas.length + 1}`, ...l }])[0]!), q),
      update: (m: Linha) => ((mudanca = m), q),
      maybeSingle: async () => ({ data: executar().data[0] ?? null, error: null }),
      then: (ok: (r: unknown) => unknown) => Promise.resolve(executar()).then(ok),
    };
    return q;
  },
  rpc: async (nome: string, args: Linha) => {
    if (nome === "emit_event") eventos.push(args);
    return { data: nome === "encrypt_cpf" ? "cifrado" : null, error: null };
  },
} as unknown as SupabaseClient;

const campo = (key: string, type: CampoDoForm["type"], extra: Partial<CampoDoForm> = {}): CampoDoForm => ({
  ...campoNovo(type), key, label: key, ...extra,
});

function formulario(mudar: Partial<FormularioParaReceber> = {}): FormularioParaReceber {
  return {
    id: "form-1", organization_id: ORG, name: "Site", pipeline_id: "funil", stage_id: "etapa",
    fields: [
      campo("nome", "text", { destino: "nome" }), campo("email", "email"), campo("telefone", "phone"),
      campo("cpf", "cpf"), campo("faixa", "select", { destino: "campo_lead", campo: "faixa" }),
      campo("recado", "textarea"),
    ],
    config: { ...formularioNovo().config, etiquetas: ["site"] },
    ...mudar,
  };
}

const ENVIO = "99999999-9999-4999-8999-999999999999";
const enviar = (form: FormularioParaReceber, valores: Record<string, ValorDaResposta>, envioId = ENVIO) =>
  receberEnvio(admin, form, { envioId, valores, utm: { utm_campaign: "natal" }, origin: null, remoteIp: null, userAgent: null });

const historico = () => banco.webhook_lead_captures ?? [];
const ANA = { nome: "Ana", telefone: "+5511988887777", email: "ana@exemplo.com" };

beforeEach(() => {
  banco = {
    contacts: [],
    webhook_sources: [{ id: "form-1", organization_id: ORG }],
    custom_field_definitions: [
      { organization_id: ORG, entity: "lead", key: "faixa", type: "select", options: [{ value: "ate_5k", label: "Até R$ 5 mil" }] },
    ],
  };
  eventos = [];
  h.criarLead.mockReset().mockResolvedValue({ id: "lead-1" });
  h.alterarLead.mockReset().mockResolvedValue({});
  h.alterarContato.mockReset().mockResolvedValue({});
});

describe("envio de um formulário", () => {
  it("pessoa nova: cria contato e lead, registra e emite o gatilho só com ids", async () => {
    const r = await enviar(formulario(), { ...ANA, cpf: "529.982.247-25", faixa: "Até R$ 5 mil", recado: "oi" });

    expect(r).toMatchObject({ desfecho: "criado", leadId: "lead-1" });
    expect(banco.contacts![0]).toMatchObject({ name: "Ana", email: "ana@exemplo.com", tags: ["site"], source: "formulario" });
    expect(h.criarLead.mock.calls[0]![2]).toMatchObject({
      pipeline_id: "funil", stage_id: "etapa", tags: ["site"], external_id: ENVIO,
      custom_fields: { faixa: "ate_5k" },
      source_metadata: { utm_campaign: "natal", webhook_source_id: "form-1" },
    });
    expect(historico()[0]).toMatchObject({ outcome: "criado", source_kind: "form", lead_id: "lead-1" });
    expect(eventos).toHaveLength(1);
    expect(eventos[0]).toMatchObject({ p_event_type: "form.submitted", p_entity_kind: "contact", p_organization_id: ORG });
    expect(JSON.stringify(eventos[0])).not.toMatch(/Ana|ana@|98888|Até R\$/);
  });

  it("o CPF nunca aparece inteiro no histórico nem no que vai ao webhook externo", async () => {
    const r = await enviar(formulario(), { ...ANA, cpf: "529.982.247-25" });
    expect(historico()[0]!.fields).toMatchObject({ cpf: "***.***.***-25" });
    expect(r!.respostas).toMatchObject({ cpf: "***.***.***-25" });
    expect(JSON.stringify([historico(), r])).not.toContain("982.247");
  });

  it("quem já existe só ganha o que estava em branco", async () => {
    banco.contacts = [{
      id: "c1", organization_id: ORG, name: "Ana Maria", phone_number: ANA.telefone, email: null, tags: ["vip"], custom_fields: {},
    }];
    const r = await enviar(formulario(), { ...ANA, nome: "Invasor" });
    expect(r!.contactId).toBe("c1");
    expect(banco.contacts).toHaveLength(1);
    expect(h.alterarContato.mock.calls[0]![3]).toEqual({ email: ANA.email, tags: ["vip", "site"] });
  });

  it("contato de outra empresa com o mesmo telefone não é usado", async () => {
    banco.contacts = [{ id: "alheio", organization_id: "org-b", phone_number: ANA.telefone, email_normalized: ANA.email }];
    const r = await enviar(formulario(), ANA);
    expect(r!.contactId).not.toBe("alheio");
    expect(h.alterarContato).not.toHaveBeenCalled();
  });

  it("clique duplo: o mesmo envio não cria outro lead nem dispara de novo", async () => {
    await enviar(formulario(), ANA);
    const segundo = await enviar(formulario(), ANA);
    expect(segundo).toMatchObject({ desfecho: "duplicado", respostas: null });
    expect(h.criarLead).toHaveBeenCalledTimes(1);
    expect(eventos).toHaveLength(1);
    expect(historico()).toHaveLength(1);
  });

  it("sem funil: só contato, e o gatilho dispara sem lead", async () => {
    const r = await enviar(formulario({ pipeline_id: null, stage_id: null }), ANA);
    expect(r).toMatchObject({ desfecho: "contato", leadId: null });
    expect(h.criarLead).not.toHaveBeenCalled();
    expect(eventos[0]!.p_payload).toMatchObject({ form_id: "form-1", lead_id: null });
  });

  it("o lead recusado não perde o contato: a equipe vê o motivo e nada dispara", async () => {
    h.criarLead.mockRejectedValue(new ApiError(422, "stage_archived", undefined, "r", "etapa arquivada"));
    const r = await enviar(formulario(), ANA);
    expect(r).toMatchObject({ desfecho: "recusado", leadId: null, respostas: null });
    expect(banco.contacts).toHaveLength(1);
    expect(historico()[0]!.reject_reason).toBeTruthy();
    expect(eventos).toHaveLength(0);
  });
});

describe("a mesma pessoa envia de novo", () => {
  beforeEach(() => {
    banco.contacts = [{ id: "c1", organization_id: ORG, name: "Ana", phone_number: ANA.telefone, email: ANA.email, tags: ["site"], custom_fields: {} }];
    banco.crm_leads = [{ id: "aberto", organization_id: ORG, pipeline_id: "funil", contact_id: "c1", status: "open", tags: [] }];
  });
  const com = (reenvio: "novo" | "atualizar") => formulario({ config: { ...formulario().config, reenvio } });

  it("“Criar outro lead” cria", async () => {
    expect(await enviar(com("novo"), ANA)).toMatchObject({ desfecho: "criado" });
    expect(h.alterarLead).not.toHaveBeenCalled();
  });

  it("“Atualizar o lead aberto” atualiza o que está aberto e dispara o gatilho", async () => {
    const r = await enviar(com("atualizar"), { ...ANA, faixa: "Até R$ 5 mil" });
    expect(r).toMatchObject({ desfecho: "atualizado", leadId: "aberto" });
    expect(h.alterarLead.mock.calls[0]!.slice(2)).toEqual(["aberto", { custom_fields: { faixa: "ate_5k" }, tags: ["site"] }]);
    expect(h.criarLead).not.toHaveBeenCalled();
    expect(eventos).toHaveLength(1);
  });

  it("“Atualizar o lead aberto” sem lead aberto cria", async () => {
    banco.crm_leads![0]!.status = "won";
    expect(await enviar(com("atualizar"), ANA)).toMatchObject({ desfecho: "criado" });
  });
});
