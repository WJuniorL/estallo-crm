import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * O e-mail do aviso só sai para quem ligou a categoria, e só a passagem para
 * uma pessoa (`handoff`) entre os avisos da Central vai por e-mail.
 */
const sendEmail = vi.hoisted(() => vi.fn());
const estado = vi.hoisted(() => ({
  membros: [] as Array<{ user_id: string }>,
  kind: "handoff",
  filtros: [] as Array<[string, unknown]>,
}));

function consulta(tabela: string) {
  const q: Record<string, unknown> = {};
  const encadeia = (nome: string) => (col: string, val: unknown) => {
    estado.filtros.push([`${tabela}.${nome}.${col}`, val]);
    return q;
  };
  Object.assign(q, {
    select: () => q,
    eq: encadeia("eq"),
    is: encadeia("is"),
    contains: encadeia("contains"),
    in: encadeia("in"),
    maybeSingle: async () => ({
      data:
        tabela === "agent_inbox_items"
          ? { id: "a1", kind: estado.kind, ref_kind: "conversation", ref_id: "c1", title: "x", body: null }
          : tabela === "organizations"
            ? { locale: "pt-BR" }
            : { title: "Negócio da Ana", pipeline_id: "p1" },
      error: null,
    }),
    then: (ok: (v: unknown) => void) => ok({ data: estado.membros, error: null }),
  });
  return q;
}

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: consulta,
    auth: { admin: { getUserById: async (id: string) => ({ data: { user: { email: `${id}@x.com` } } }) } },
  }),
}));
vi.mock("@/lib/email/roteador", () => ({ sendEmail }));
vi.mock("@/lib/branding/saida", () => ({
  marcaDaSaida: async () => ({ nome: "Estallo CRM", logoUrl: null, accent: "#00f", accentFg: "#fff" }),
  NEUTROS_DE_SAIDA: { fundo: "#fff", texto: "#000", suave: "#666" },
}));

import { emailDosAvisosHandler } from "./avisos-por-email";

const evento = (event_type: string, payload: Record<string, unknown>) =>
  ({ id: "e1", organization_id: "org1", event_type, payload, entity_id: null }) as never;

describe("avisos por e-mail", () => {
  beforeEach(() => {
    sendEmail.mockReset().mockResolvedValue({ ok: true, via: "smtp" });
    estado.membros = [];
    estado.filtros = [];
    estado.kind = "handoff";
  });

  it("menção: envia a quem ligou, filtrando pela categoria e pelo mencionado", async () => {
    estado.membros = [{ user_id: "u1" }];
    const r = await emailDosAvisosHandler.handle(evento("user.mentioned", { to_user_id: "u1", conversation_id: "c1" }));
    expect(r.status).toBe("ok");
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendEmail.mock.calls[0]![0].to).toBe("u1@x.com");
    expect(estado.filtros).toContainEqual(["user_organizations.contains.avisos_por_email", ["mention"]]);
    expect(estado.filtros).toContainEqual(["user_organizations.eq.user_id", "u1"]);
  });

  it("menção com o e-mail desligado: não envia", async () => {
    const r = await emailDosAvisosHandler.handle(evento("user.mentioned", { to_user_id: "u1", conversation_id: "c1" }));
    expect(r.status).toBe("skipped");
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("aviso da Central que não é passagem: não vai por e-mail", async () => {
    estado.membros = [{ user_id: "u1" }];
    estado.kind = "modelo_revisado";
    const r = await emailDosAvisosHandler.handle(evento("central.aviso_criado", { item_id: "a1" }));
    expect(r.detail).toBe("fora_do_email");
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("passagem para uma pessoa: envia a todos que ligaram, sem dado do cliente", async () => {
    estado.membros = [{ user_id: "u1" }, { user_id: "u2" }];
    const r = await emailDosAvisosHandler.handle(evento("central.aviso_criado", { item_id: "a1" }));
    expect(r.detail).toBe("sent:2");
    expect(sendEmail.mock.calls[0]![0].subject).toContain("A IA passou uma conversa para a equipe");
  });
});

describe("aviso de saldo de Otis Coins por e-mail", () => {
  it("vai a quem ligou a categoria E é admin ou gerente", async () => {
    sendEmail.mockReset().mockResolvedValue({ ok: true, via: "smtp" });
    estado.membros = [{ user_id: "u1" }];
    estado.filtros = [];
    estado.kind = "otis_coins_zerado";
    const r = await emailDosAvisosHandler.handle(evento("central.aviso_criado", { item_id: "a1" }));
    expect(r.detail).toBe("sent:1");
    expect(sendEmail.mock.calls[0]![0].subject).toContain("Seus Otis Coins acabaram");
    expect(estado.filtros).toContainEqual(["user_organizations.contains.avisos_por_email", ["otis_coins"]]);
    expect(estado.filtros).toContainEqual(["user_organizations.in.role", ["admin", "manager"]]);
  });
});
