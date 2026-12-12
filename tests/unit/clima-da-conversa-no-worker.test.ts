/**
 * O CLIMA DA CONVERSA PELO WORKER DE VERDADE — `processSentiment`, não o medidor.
 *
 * Aqui roda o worker inteiro, com o modelo da plataforma REAL (`modeloDaPlataforma`)
 * e o log REAL (`logInvocation`) gravando num banco de brinquedo — as linhas de
 * `llm_calls` são afirmadas como ficaram, não como o worker pediu que ficassem.
 */
import { randomUUID } from "node:crypto";

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({ env: {} }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
// O Postgres direto, que a cola dos pedidos usa para as MESMAS perguntas do
// dreno e do turno (há quem atenda o número, a pessoa com o contato, as
// palavras de passagem): de brinquedo, lido do mesmo banco (`fazerPool`).
vi.mock("@/lib/agent-engine/db/request-pool", () => ({ getRequestPool: vi.fn() }));
vi.mock("@/lib/ai/cost", () => ({ computeCost: vi.fn(async () => 1) }));
vi.mock("ai", () => ({ generateObject: vi.fn() }));
import { generateObject } from "ai";

import { getRequestPool } from "@/lib/agent-engine/db/request-pool";
import { createAdminClient } from "@/lib/supabase/admin";
import type { EventRow } from "@/lib/event-log/dispatcher";
import { processSentiment } from "@/workers/ai-sentiment-worker";

type Linha = Record<string, unknown>;
/** As tabelas que os casos afirmam são nomeadas; o resto nasce vazio sob demanda. */
interface Banco {
  [tabela: string]: Linha[] | undefined;
  messages: Linha[];
  llm_calls: Linha[];
  agent_inbox_items: Linha[];
}

/** Uma organização por caso. */
let ORG = "";
const MSG = "22222222-2222-4222-8222-222222222222";
const CONV = "33333333-3333-4333-8333-333333333333";

// ── Banco de brinquedo: filtra, ordena, grava e conta ────────────────────────
//
// Mais caro que devolver objeto fixo, e é o que deixa o teste medir a CONSULTA:
// um dublê que devolvesse sempre a mesma credencial aprovaria o worker que não
// filtra por organização nem por provedor.

interface Consulta {
  select(colunas?: string, opcoes?: { count?: string; head?: boolean }): Consulta;
  insert(linha: Linha | Linha[]): Consulta;
  update(mudanca: Linha): Consulta;
  eq(coluna: string, valor: unknown): Consulta;
  is(coluna: string, valor: unknown): Consulta;
  in(coluna: string, valores: unknown[]): Consulta;
  not(coluna: string, operador: string, valor: unknown): Consulta;
  filter(coluna: string, operador: string, valor: unknown): Consulta;
  gte(coluna: string, valor: unknown): Consulta;
  order(coluna: string, opcoes?: { ascending?: boolean }): Consulta;
  limit(n: number): Consulta;
  maybeSingle(): Promise<{ data: Linha | null; error: null }>;
  single(): Promise<{ data: Linha | null; error: null }>;
  then<T>(ok: (v: unknown) => T, falha?: (e: unknown) => T): Promise<T>;
}

/** Os `default` do schema que os casos leem de volta (`agent_inbox_items.status`). */
const PADROES_DO_SCHEMA: Record<string, Linha> = { agent_inbox_items: { status: "open" } };


function fazerAdmin(banco: Banco, rpcs: Linha[]) {
  const from = (tabela: string): Consulta => {
    const filtros: Array<(l: Linha) => boolean> = [];
    let modo: "select" | "insert" | "update" = "select";
    let soContar = false;
    let mudanca: Linha = {};
    let novas: Linha[] = [];
    let ordem: { coluna: string; asc: boolean } | null = null;
    let limite: number | null = null;

    const tabelaViva = (): Linha[] => (banco[tabela] ??= []);
    const filtradas = (): Linha[] => {
      let ls = tabelaViva().filter((l) => filtros.every((f) => f(l)));
      if (ordem) {
        const { coluna, asc } = ordem;
        ls = [...ls].sort((a, b) => ((a[coluna] as never) < (b[coluna] as never) ? -1 : 1) * (asc ? 1 : -1));
      }
      return limite === null ? ls : ls.slice(0, limite);
    };
    const executar = () => {
      if (modo === "insert") {
        tabelaViva().push(...novas);
        return { data: null, error: null };
      }
      if (modo === "update") {
        for (const l of filtradas()) Object.assign(l, mudanca);
        return { data: null, error: null };
      }
      const ls = filtradas();
      return soContar ? { data: null, count: ls.length, error: null } : { data: ls, error: null };
    };

    const c: Consulta = {
      select: (_colunas, opcoes) => {
        if (opcoes?.head === true) soContar = true;
        return c;
      },
      insert: (linha) => {
        modo = "insert";
        novas = (Array.isArray(linha) ? linha : [linha]).map((l) => ({ ...PADROES_DO_SCHEMA[tabela], ...l }));
        return c;
      },
      update: (m) => {
        modo = "update";
        mudanca = m;
        return c;
      },
      eq: (col, val) => (filtros.push((l) => l[col] === val), c),
      is: (col, val) => (filtros.push((l) => (l[col] ?? null) === val), c),
      in: (col, vals) => (filtros.push((l) => vals.includes(l[col])), c),
      not: (col, _op, val) => (filtros.push((l) => (l[col] ?? null) !== val), c),
      // Só o operador que o worker usa: `isdistinct` casa NULL (é `IS DISTINCT
      // FROM`), e um operador desconhecido explode em vez de casar tudo calado.
      filter: (col, op, val) => {
        if (op !== "isdistinct") throw new Error(`filter não emulado: ${op}`);
        return (filtros.push((l) => (l[col] ?? null) !== val), c);
      },
      gte: (col, val) => (filtros.push((l) => (l[col] as never) >= (val as never)), c),
      order: (col, opcoes) => ((ordem = { coluna: col, asc: opcoes?.ascending !== false }), c),
      limit: (n) => ((limite = n), c),
      maybeSingle: () => Promise.resolve({ data: filtradas()[0] ?? null, error: null }),
      single: () => Promise.resolve({ data: filtradas()[0] ?? null, error: null }),
      then: (ok, falha) => Promise.resolve(executar()).then(ok, falha),
    };
    return c;
  };

  return {
    from,
    rpc: (nome: string, args: Linha) => {
      rpcs.push({ nome, ...args });
      return Promise.resolve({ data: null, error: null });
    },
  };
}

function montarBanco(): Banco {
  return {
    organizations: [{ id: ORG, status: "active", settings: {}, locale: "pt-BR" }],
    messages: [
      {
        id: MSG,
        organization_id: ORG,
        conversation_id: CONV,
        body: "já é a terceira vez que eu peço isso",
        direction: "inbound",
        metadata: {},
      },
    ],
    // `organizations` é o embed que o portão de elegibilidade lê: sem status a
    // empresa não opera, e o worker pula antes de medir (a régua do handoff).
    conversations: [
      { id: CONV, organization_id: ORG, channel_session_id: null, active_ai_agent_id: null, organizations: { status: "active" } },
    ],
    // O worker só mede com um agente no ar (#1936): sem ele, sai com `nenhum_agente_no_ar`.
    ai_agents: [
      {
        id: "66666666-6666-4666-8666-666666666666",
        organization_id: ORG,
        kind: "mcp_agent",
        is_active: true,
        paused_at: null,
        published_version_id: "77777777-7777-4777-8777-777777777777",
        archived_at: null,
        config: {},
        priority: 0,
        created_at: "2026-01-01T00:00:00.000Z",
      },
    ],
    ai_agent_versions: [],
    llm_calls: [],
    agent_inbox_items: [],
  };
}

const evento = (): EventRow =>
  ({
    id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
    organization_id: ORG,
    entity_id: MSG,
    payload: { message_id: MSG, conversation_id: CONV },
  }) as unknown as EventRow;

/** O log é fire-and-forget (`queueMicrotask`): espera a linha cair no banco. */
async function drenar(): Promise<void> {
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
}

/** O Postgres do dreno e do turno, de brinquedo: respondido a partir do mesmo `banco`. */
function fazerPool(banco: Banco) {
  const de = (t: string) => (banco[t] ?? []).filter((l) => l.organization_id === ORG);
  /**
   * O agente EXECUTA: não arquivado, com a versão apontada publicada. Pausar
   * pela tela NÃO limpa o ponteiro (só grava `paused_at`): o portão pedido
   * sem os pausados — o SQL cujo CÓDIGO filtra `paused_at is null` — os tira.
   *
   * O dublê lê o SQL sem os comentários `--`, como o Postgres lê. Um comentário
   * dentro do SQL do portão já citou a coluna, e `includes("paused_at")` sobre o
   * texto inteiro respondia "sem pausados" também para o SQL do dreno: tirar
   * `{ ignorarPausados: true }` do worker deixava estes casos verdes.
   */
  const versaoQueExecuta = (agenteId: unknown, semPausados = false): Linha | null => {
    const a = de("ai_agents").find(
      (x) => x.id === agenteId && (x.archived_at ?? null) === null && (!semPausados || (x.paused_at ?? null) === null),
    );
    return (a && de("ai_agent_versions").find((v) => v.id === a.published_version_id && v.status === "published")) ?? null;
  };
  const roteadoresAtivos = (sessao: unknown) => de("ai_routers").filter((r) => r.is_active === true && r.channel_session_id === sessao);
  const doRoteador = (sessao: unknown) =>
    roteadoresAtivos(sessao).flatMap((r) => [
      r.fallback_agent_id,
      ...(banco.ai_router_members ?? []).filter((m) => m.router_id === r.id).map((m) => m.agent_id),
    ]);
  const naSessao = (sessao: unknown, semPausados = false) =>
    de("ai_agents").filter((a) => versaoQueExecuta(a.id, semPausados)?.channel_session_id === sessao).map((a) => a.id);
  return {
    query: async (sql: string, params: unknown[]) => {
      if (sql.includes("tem_agente")) {
        const [, sessao] = params;
        const semPausados = sql.replace(/--.*$/gm, "").includes("paused_at is null");
        return {
          rows: [
            {
              tem_agente: naSessao(sessao, semPausados).length > 0,
              tem_roteador: doRoteador(sessao).some((id) => versaoQueExecuta(id, semPausados) !== null),
            },
          ],
        };
      }
      // As mensagens do cliente depois da última resposta, na ordem do banco de brinquedo.
      if (sql.includes("media_derived_text")) {
        const [, conversa] = params;
        const daConversa = de("messages").filter((m) => m.conversation_id === conversa);
        const ultimaResposta = daConversa.map((m) => m.direction).lastIndexOf("outbound");
        return {
          rows: daConversa
            .slice(ultimaResposta + 1)
            .reverse()
            .map((m) => ({ type: "text", body: m.body ?? null, media_url: null, media_storage_path: null, media_derived_text: null })),
        };
      }
      if (sql.includes("handoff_keywords")) {
        const [, sessao, conversa] = params;
        const daCampanha = de("campaign_recipients")
          .filter((r) => r.conversation_id === conversa)
          .map((r) => (banco.campaigns ?? []).find((c) => c.id === r.campaign_id)?.agent_id);
        const candidatos = new Set([...naSessao(sessao), ...doRoteador(sessao), ...daCampanha]);
        return {
          rows: [...candidatos].flatMap((id) => {
            const v = versaoQueExecuta(id);
            return v ? [{ handoff_keywords: (v.handoff_keywords as string[] | undefined) ?? [] }] : [];
          }),
        };
      }
      if (sql.includes("force_human")) {
        const [, contato] = params;
        const c = de("contacts").find((x) => x.id === contato);
        const calada = de("conversations").some(
          (v) => v.contact_id === contato && typeof v.bot_silenced_until === "string" && Date.parse(v.bot_silenced_until) > Date.now(),
        );
        return { rows: c ? [{ handoff: c.force_human === true || calada }] : [] };
      }
      throw new Error(`consulta inesperada ao Postgres: ${sql.slice(0, 80)}`);
    },
  };
}

/** `banco` entra por fora quando o caso roda o worker duas vezes no mesmo mundo. */
async function rodar(banco: Banco = montarBanco()) {
  const rpcs: Linha[] = [];
  vi.mocked(createAdminClient).mockReturnValue(
    fazerAdmin(banco, rpcs) as unknown as ReturnType<typeof createAdminClient>,
  );
  vi.mocked(getRequestPool).mockReturnValue(fazerPool(banco) as unknown as ReturnType<typeof getRequestPool>);
  const resultado = await processSentiment(evento());
  await drenar();
  return { resultado, banco, rpcs };
}

beforeEach(() => {
  ORG = randomUUID();
  vi.clearAllMocks();
  vi.stubEnv("AI_PROVIDER", "");
  vi.stubEnv("AI_MODEL", "");
  vi.stubEnv("OPENAI_API_KEY", "sk-da-instalacao");
  vi.mocked(generateObject).mockResolvedValue({
    object: { sentiment_score: 0.2, reasoning_short: "cliente repetindo o pedido" },
    usage: { inputTokens: 40, outputTokens: 12 },
  } as unknown as Awaited<ReturnType<typeof generateObject>>);
});

describe("o clima roda com a chave da instalação", () => {
  it("mede no modelo da plataforma e grava a linha de custo", async () => {
    const { resultado, banco } = await rodar();

    expect(resultado, `o worker desistiu: ${resultado.reason ?? "-"}`).toMatchObject({
      skipped: false,
      sentiment_score: 0.2,
    });
    expect(generateObject).toHaveBeenCalledTimes(1);
    expect(banco.llm_calls).toHaveLength(1);
    expect(banco.llm_calls[0]).toMatchObject({
      purpose: "sentiment_classify",
      provider: "openai",
      model: "openai/gpt-6-luna",
      status: "ok",
    });
    expect(banco.messages[0]!.metadata).toMatchObject({ sentiment_score: 0.2 });
  });

  it("sem chave, pula sem chamar ninguém e sem linha (controle)", async () => {
    vi.stubEnv("OPENAI_API_KEY", "");
    const { resultado, banco } = await rodar();

    expect(resultado).toEqual({ skipped: true, reason: "ai_gateway_key_missing" });
    expect(generateObject).not.toHaveBeenCalled();
    expect(banco.llm_calls).toHaveLength(0);
  });
});

describe("LGPD: a nota não volta para uma mensagem anonimizada durante a medição", () => {
  // A corrida: o worker lê a mensagem, o contato é anonimizado enquanto o
  // modelo classifica (body vira o sentinela, metadata vira `{}`), e o UPDATE
  // regravaria a foto antiga da metadata mais a nota. O controle do caminho
  // vivo é o primeiro caso acima, que afirma a nota gravada.
  it("lê → anonimiza → grava: metadata continua `{}`", async () => {
    const banco = montarBanco();
    banco.messages[0]!.metadata = { push_name: "Maria Silva" };
    vi.mocked(generateObject).mockImplementationOnce((async () => {
      Object.assign(banco.messages[0]!, { body: "[mensagem anonimizada]", metadata: {} });
      return {
        object: { sentiment_score: 0.2, reasoning_short: "cliente repetindo o pedido" },
        usage: { inputTokens: 40, outputTokens: 12 },
      };
    }) as unknown as typeof generateObject);

    await rodar(banco);

    expect(generateObject).toHaveBeenCalledTimes(1);
    expect(banco.messages[0]!.metadata).toEqual({});
  });
});
