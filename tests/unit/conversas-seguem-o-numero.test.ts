import { beforeEach, describe, expect, it, vi } from "vitest";

const auditoria = vi.hoisted(() => vi.fn());
vi.mock("@/lib/audit", () => ({ audit: auditoria }));

import {
  canaisQuePerderamONumero,
  conversasSeguemONumero,
} from "@/lib/channels/conversas-seguem-o-numero";

const ORG = "00000000-0000-4000-8000-0000000000a1";
const OUTRA_ORG = "00000000-0000-4000-8000-0000000000b2";
const NOVO = "00000000-0000-4000-8000-000000000001";
const ANTIGO = "00000000-0000-4000-8000-000000000002";
const NUMERO = "5511999998888";

type Linha = Record<string, unknown>;

/** Um Postgres de brinquedo: só o que a rotina pergunta, com os filtros de verdade. */
function bancoDeMentira(tabelas: { channel_sessions: Linha[]; conversations: Linha[] }) {
  const consultas: Array<{ tabela: string; filtros: Array<[string, string, unknown]> }> = [];

  function from(tabela: "channel_sessions" | "conversations") {
    const filtros: Array<[string, string, unknown]> = [];
    let patch: Linha | null = null;
    let limite = Infinity;
    const construtor: Record<string, unknown> = {};

    const aplicar = () => {
      let linhas = tabelas[tabela].filter((l) =>
        filtros.every(([op, col, val]) => {
          if (op === "eq") return l[col] === val;
          if (op === "neq") return l[col] !== val;
          return (val as unknown[]).includes(l[col]);
        }),
      );
      linhas = linhas.slice(0, limite);
      if (patch) for (const l of linhas) Object.assign(l, patch);
      return linhas;
    };
    const executar = () => {
      consultas.push({ tabela, filtros: [...filtros] });
      return { data: aplicar().map((l) => ({ ...l })), error: null };
    };

    construtor.select = () => construtor;
    construtor.update = (p: Linha) => {
      patch = p;
      return construtor;
    };
    construtor.eq = (c: string, v: unknown) => (filtros.push(["eq", c, v]), construtor);
    construtor.neq = (c: string, v: unknown) => (filtros.push(["neq", c, v]), construtor);
    construtor.in = (c: string, v: unknown[]) => (filtros.push(["in", c, v]), construtor);
    construtor.limit = (n: number) => ((limite = n), construtor);
    construtor.maybeSingle = async () => {
      const { data, error } = executar();
      return { data: data[0] ?? null, error };
    };
    construtor.then = (ok: (v: unknown) => unknown) => Promise.resolve(executar()).then(ok);
    return construtor;
  }

  return { admin: { from } as never, consultas };
}

function canal(id: string, extra: Linha = {}): Linha {
  return {
    id,
    organization_id: ORG,
    provider: "waha",
    status: "WORKING",
    archived_at: null,
    phone_number: NUMERO,
    ...extra,
  };
}

function conversa(id: string, canalId: string, extra: Linha = {}): Linha {
  return {
    id,
    organization_id: ORG,
    channel_session_id: canalId,
    channel: "whatsapp",
    is_group: false,
    ...extra,
  };
}

beforeEach(() => auditoria.mockClear());

describe("canaisQuePerderamONumero", () => {
  it("arquivado e fora de WORKING perderam; WORKING não", () => {
    const r = canaisQuePerderamONumero(
      [
        { id: "a", status: "WORKING", archived_at: "2026-12-01" },
        { id: "b", status: "FAILED", archived_at: null },
        { id: "c", status: "working", archived_at: null },
        { id: "d", status: null, archived_at: null },
      ],
      "novo",
    );
    expect(r).toEqual(["a", "b", "d"]);
  });

  it("nunca devolve o próprio canal novo", () => {
    expect(
      canaisQuePerderamONumero([{ id: "novo", status: "FAILED", archived_at: null }], "novo"),
    ).toEqual([]);
  });
});

describe("conversasSeguemONumero", () => {
  it("leva as conversas 1:1 do canal arquivado para o novo, em mais de um lote", async () => {
    const conversas = Array.from({ length: 250 }, (_, i) => conversa(`c${i}`, ANTIGO));
    const banco = bancoDeMentira({
      channel_sessions: [
        canal(NOVO),
        canal(ANTIGO, { status: "STOPPED", archived_at: "2026-12-01" }),
      ],
      conversations: conversas,
    });

    const r = await conversasSeguemONumero(banco.admin, {
      organizationId: ORG,
      canalNovoId: NOVO,
      numero: NUMERO,
      pausaMs: 0,
    });

    expect(r).toEqual({ canais: 1, movidas: 250 });
    expect(conversas.every((c) => c.channel_session_id === NOVO)).toBe(true);
    expect(auditoria).toHaveBeenCalledTimes(1);
    expect(auditoria.mock.calls[0]?.[0]).toMatchObject({
      action: "channel.conversations_moved",
      organizationId: ORG,
      metadata: { de: ANTIGO, para: NOVO, conversas: 250 },
    });
  });

  it("é idempotente: a segunda chamada não encontra o que mover nem audita", async () => {
    const banco = bancoDeMentira({
      channel_sessions: [canal(NOVO), canal(ANTIGO, { status: "FAILED" })],
      conversations: [conversa("c1", ANTIGO)],
    });
    const entrada = { organizationId: ORG, canalNovoId: NOVO, numero: NUMERO, pausaMs: 0 };

    expect((await conversasSeguemONumero(banco.admin, entrada)).movidas).toBe(1);
    expect(await conversasSeguemONumero(banco.admin, entrada)).toEqual({ canais: 0, movidas: 0 });
    expect(auditoria).toHaveBeenCalledTimes(1);
  });

  it("não toca grupo, rede social, outra conversa nem outra organização", async () => {
    const grupo = conversa("g", ANTIGO, { is_group: true });
    const social = conversa("s", ANTIGO, { channel: "instagram" });
    const doOutroCanal = conversa("o", "00000000-0000-4000-8000-000000000009");
    const deOutraOrg = conversa("x", ANTIGO, { organization_id: OUTRA_ORG });
    const alvo = conversa("a", ANTIGO);
    const banco = bancoDeMentira({
      channel_sessions: [canal(NOVO), canal(ANTIGO, { status: "FAILED" })],
      conversations: [grupo, social, doOutroCanal, deOutraOrg, alvo],
    });

    await conversasSeguemONumero(banco.admin, {
      organizationId: ORG,
      canalNovoId: NOVO,
      numero: NUMERO,
      pausaMs: 0,
    });

    expect(alvo.channel_session_id).toBe(NOVO);
    expect(grupo.channel_session_id).toBe(ANTIGO);
    expect(social.channel_session_id).toBe(ANTIGO);
    expect(doOutroCanal.channel_session_id).toBe("00000000-0000-4000-8000-000000000009");
    expect(deOutraOrg.channel_session_id).toBe(ANTIGO);
  });

  it("não esvazia um canal que ainda está WORKING no mesmo número", async () => {
    const c = conversa("c1", ANTIGO);
    const banco = bancoDeMentira({
      channel_sessions: [canal(NOVO), canal(ANTIGO)],
      conversations: [c],
    });

    const r = await conversasSeguemONumero(banco.admin, {
      organizationId: ORG,
      canalNovoId: NOVO,
      numero: NUMERO,
      pausaMs: 0,
    });

    expect(r.movidas).toBe(0);
    expect(c.channel_session_id).toBe(ANTIGO);
  });

  it("só mexe quando o canal novo de fato envia: WORKING, ativo e por QR", async () => {
    for (const novo of [
      canal(NOVO, { status: "SCAN_QR_CODE" }),
      canal(NOVO, { archived_at: "2026-12-01" }),
      canal(NOVO, { provider: "meta" }),
    ]) {
      const c = conversa("c1", ANTIGO);
      const banco = bancoDeMentira({
        channel_sessions: [novo, canal(ANTIGO, { status: "FAILED" })],
        conversations: [c],
      });
      const r = await conversasSeguemONumero(banco.admin, {
        organizationId: ORG,
        canalNovoId: NOVO,
        numero: NUMERO,
        pausaMs: 0,
      });
      expect(r.movidas).toBe(0);
      expect(c.channel_session_id).toBe(ANTIGO);
    }
  });

  it("outro número não é este número", async () => {
    const c = conversa("c1", ANTIGO);
    const banco = bancoDeMentira({
      channel_sessions: [
        canal(NOVO),
        canal(ANTIGO, { status: "FAILED", phone_number: "5511000000000" }),
      ],
      conversations: [c],
    });
    const r = await conversasSeguemONumero(banco.admin, {
      organizationId: ORG,
      canalNovoId: NOVO,
      numero: NUMERO,
      pausaMs: 0,
    });
    expect(r.movidas).toBe(0);
  });

  it("todo filtro de leitura e escrita leva organization_id", async () => {
    const banco = bancoDeMentira({
      channel_sessions: [canal(NOVO), canal(ANTIGO, { status: "FAILED" })],
      conversations: [conversa("c1", ANTIGO)],
    });
    await conversasSeguemONumero(banco.admin, {
      organizationId: ORG,
      canalNovoId: NOVO,
      numero: NUMERO,
      pausaMs: 0,
    });
    expect(banco.consultas.length).toBeGreaterThan(0);
    for (const c of banco.consultas) {
      expect(c.filtros).toContainEqual(["eq", "organization_id", ORG]);
    }
  });
});
