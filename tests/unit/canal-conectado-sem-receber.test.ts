import { beforeEach, describe, expect, it } from "vitest";

/**
 * O canal que diz "conectado" e não recebe nada (WAHA 2026.7.2, dez/2026).
 *
 * Prende: a regra do silêncio; que o aviso nasça de `WORKING`; e — o caso fácil
 * de errar — que o webhook de status `WORKING`, que a própria sessão surda
 * dispara a cada reconexão, NÃO feche o aviso. Só quem mediu o silêncio fecha.
 */
import {
  EPISODIO_SEM_RECEBER,
  avisoDaConexao,
  sincronizarSaudeDaConexao,
} from "@/lib/channels/health";
import { medirSilencio } from "@/lib/channels/silencio";

const AGORA = new Date("2026-12-06T12:00:00Z");
const h = (horasAtras: number) => new Date(AGORA.getTime() - horasAtras * 3_600_000).toISOString();
const ANTIGO = h(24 * 30);

describe("medirSilencio", () => {
  it("canal com movimento e 30 h sem entrada → surdo", () => {
    expect(medirSilencio([h(30), h(50), h(80)], AGORA, ANTIGO)).toEqual({ horas: 30 });
  });
  it("uma entrada recente basta para estar saudável", () => {
    expect(medirSilencio([h(2), h(50), h(80)], AGORA, ANTIGO)).toBeNull();
  });
  it("menos de 3 conversas = canal sem movimento, silêncio não estranha", () => {
    expect(medirSilencio([h(30), h(50)], AGORA, ANTIGO)).toBeNull();
    expect(medirSilencio([], AGORA, ANTIGO)).toBeNull();
  });
  it("23 h ainda não avisa", () => {
    expect(medirSilencio([h(23), h(50), h(80)], AGORA, ANTIGO)).toBeNull();
  });
  it("canal que acabou de voltar a WORKING não avisa (o reparo não gera aviso)", () => {
    expect(medirSilencio([h(30), h(50), h(80)], AGORA, h(3))).toBeNull();
  });
  it("ignora datas nulas ou inválidas", () => {
    expect(medirSilencio([null, "lixo", h(30), h(50)], AGORA, ANTIGO)).toBeNull();
  });
});

describe("avisoDaConexao com silêncio", () => {
  const viva = { reachable: true, status: "WORKING", detail: null };
  it("WORKING + silêncio → warn com o nome da conexão e as horas", () => {
    const a = avisoDaConexao({ ...viva, silencio: { horas: 30 } }, "EVA");
    expect(a).toMatchObject({
      kind: "channel_number_alert",
      severity: "warn",
      episodio: EPISODIO_SEM_RECEBER,
    });
    expect(a?.title).toContain("EVA");
    expect(a?.title).toContain("30 h");
  });
  it("WORKING sem silêncio medido, ou medido sem silêncio → nada", () => {
    expect(avisoDaConexao(viva, "EVA")).toBeNull();
    expect(avisoDaConexao({ ...viva, silencio: null }, "EVA")).toBeNull();
  });
  it("queda de verdade tem prioridade sobre o silêncio", () => {
    const a = avisoDaConexao(
      { reachable: true, status: "FAILED", detail: null, silencio: { horas: 30 } },
      "EVA",
    );
    expect(a?.episodio).toBe("FAILED");
  });
});

interface Op {
  tabela: string;
  op: string;
  payload?: unknown;
}
const ops: Op[] = [];
let escalado: string | null = null;

function chain(tabela: string, op: string, payload?: unknown): Record<string, unknown> {
  ops.push({ tabela, op, payload });
  const proxy: Record<string, unknown> = new Proxy(
    {},
    {
      get(_t, prop) {
        if (prop === "maybeSingle")
          return async () => ({ data: { escalated_status: escalado }, error: null });
        if (prop === "then") return (ok: (v: unknown) => unknown) => ok({ data: [], error: null });
        return () => proxy;
      },
    },
  ) as Record<string, unknown>;
  return proxy;
}
const admin = {
  from: (t: string) => ({
    select: () => chain(t, "select"),
    insert: (p: unknown) => chain(t, "insert", p),
    update: (p: unknown) => chain(t, "update", p),
    upsert: (p: unknown) => chain(t, "upsert", p),
  }),
} as never;
const sessao = { id: "sess-1", organization_id: "org-1", status: "WORKING" };
const viva = { reachable: true, status: "WORKING", detail: null };

beforeEach(() => {
  ops.length = 0;
  escalado = null;
});

describe("o episódio sem-receber: abre uma vez e só fecha quem mediu", () => {
  it("varredura que mediu silêncio abre o aviso na Central", async () => {
    expect(
      await sincronizarSaudeDaConexao(admin, sessao, { ...viva, silencio: { horas: 40 } }, "EVA"),
    ).toBe("avisado");
    expect(
      ops.find((o) => o.tabela === "agent_inbox_items" && o.op === "insert")?.payload,
    ).toMatchObject({
      kind: "channel_number_alert",
      severity: "warn",
      ref_kind: "channel_session",
      ref_id: "sess-1",
    });
  });

  it("segunda rodada com o mesmo silêncio não repete", async () => {
    escalado = EPISODIO_SEM_RECEBER;
    expect(
      await sincronizarSaudeDaConexao(admin, sessao, { ...viva, silencio: { horas: 41 } }, "EVA"),
    ).toBe("ja_avisado");
  });

  it("webhook de status WORKING (não mediu) NÃO fecha o aviso", async () => {
    escalado = EPISODIO_SEM_RECEBER;
    for (const origem of ["varredura", "empurrao"] as const) {
      ops.length = 0;
      expect(await sincronizarSaudeDaConexao(admin, sessao, viva, "EVA", origem)).toBe(
        "sem_mudanca",
      );
      expect(ops.some((o) => o.op === "update" || o.op === "upsert")).toBe(false);
    }
  });

  it("leitura que falhou (silencio undefined) NÃO fecha o aviso", async () => {
    escalado = EPISODIO_SEM_RECEBER;
    expect(
      await sincronizarSaudeDaConexao(admin, sessao, { ...viva, silencio: undefined }, "EVA"),
    ).toBe("sem_mudanca");
  });

  it("varredura que mediu e viu o canal receber FECHA o aviso", async () => {
    escalado = EPISODIO_SEM_RECEBER;
    expect(await sincronizarSaudeDaConexao(admin, sessao, { ...viva, silencio: null }, "EVA")).toBe(
      "resolvido",
    );
    expect(ops.find((o) => o.tabela === "agent_inbox_items" && o.op === "update")?.payload).toEqual(
      {
        status: "resolved",
      },
    );
  });
});
