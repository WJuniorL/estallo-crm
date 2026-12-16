import { describe, expect, it, vi } from "vitest";
import type pg from "pg";

import type { Passo, Roteiro } from "./schema";
import {
  escolherFluxoPeloGatilho,
  finalizarFluxoDeAtendimento,
  iniciarFluxoDeAtendimento,
  podeComecarParaOContato,
  melhorFluxoPorGatilho,
  montarResumoDoRoteiro,
  processarInboundDoFluxo,
  encerrarRoteirosVencidos,
  renderBlocoDeAtendimento,
  situacaoDoChecklist,
  valoresDoChecklist,
  type ChecklistDeAtendimento,
  type EstadoDeAtendimento,
} from "./roteiro";

// Construtores de teste: descrevem o roteiro na ordem em que as caixas aparecem
// (o formato antigo, de grafo, ficou só no jeito de escrever o caso).
type Caixa =
  | { id: string; type: "collect"; config: Omit<Extract<Passo, { tipo: "pergunta" }>, "id" | "tipo"> }
  | { id: string; type: "skill"; config: { skill_name: string } }
  | { id: string; type: "trigger"; config: Record<string, never> }
  | { id: string; type: "wait"; config: Record<string, unknown> }
  | { id: string; type: "end"; config: { outcome: string; ao_finalizar?: Roteiro["ao_finalizar"] } };

function no(node: Caixa): Caixa {
  return node;
}

/** As arestas não existem mais: a ordem do array é a ordem do roteiro. */
function aresta(_source: string, _target: string): null {
  return null;
}

function roteiroDe(nodes: Caixa[], extra: Partial<Roteiro> = {}): Roteiro {
  const passos: Passo[] = nodes.flatMap((n): Passo[] =>
    n.type === "collect"
      ? [{ id: n.id, tipo: "pergunta", ...n.config }]
      : n.type === "skill"
        ? [{ id: n.id, tipo: "skill", skill_name: n.config.skill_name }]
        : [],
  );
  const fim = nodes.find((n) => n.type === "end");
  const aoFinalizar = fim?.type === "end" ? fim.config.ao_finalizar : undefined;
  return {
    passos,
    max_tentativas_pergunta: 3,
    ...(aoFinalizar !== undefined ? { ao_finalizar: aoFinalizar } : {}),
    ...extra,
  };
}

function grafo(nodes: Caixa[], _edges?: unknown): Roteiro {
  return roteiroDe(nodes);
}

const collect = (id: string, key: string, required = true): Caixa =>
  no({ id, type: "collect", config: { key, label: key, type: "text", required, permite_correcao: true } });
const skill = (id: string, nome: string): Caixa => no({ id, type: "skill", config: { skill_name: nome } });
const trigger = (id: string): Caixa => no({ id, type: "trigger", config: {} });
const end = (id: string): Caixa => no({ id, type: "end", config: { outcome: "converted" } });

describe("melhorFluxoPorGatilho (entrada pelo motor)", () => {
  const fluxos = [
    { id: "q", nome: "Qualificação", gatilhos: ["quero uma moto", "interesse", "comprar"] },
    { id: "f", nome: "Financiamento", gatilhos: ["financiar", "parcela", "cpf"] },
    { id: "t", nome: "Troca", gatilhos: ["troca", "dar minha moto na troca"] },
  ];

  it("escolhe pelo maior número de gatilhos presentes", () => {
    expect(melhorFluxoPorGatilho(fluxos, "quero financiar, qual a parcela?")?.id).toBe("f");
  });

  it("ignora acento e caixa", () => {
    expect(melhorFluxoPorGatilho(fluxos, "QUERO DAR MINHA MOTO NA TROCA")?.id).toBe("t");
  });

  it("sem match devolve null", () => {
    expect(melhorFluxoPorGatilho(fluxos, "bom dia, tudo bem?")).toBeNull();
  });

  it("mais gatilhos na mesma mensagem vencem", () => {
    expect(melhorFluxoPorGatilho(fluxos, "tenho interesse, quero comprar")?.id).toBe("q");
  });
});

describe("situacaoDoChecklist", () => {
  const checklist: ChecklistDeAtendimento = {
    passos: roteiroDe([
      collect("c1", "cidade"),
      skill("s1", "catalogo-apresentacao"),
      collect("c2", "cnh"),
      collect("c3", "obs", false),
    ]).passos,
  };

  it("sem valores: tudo pendente e incompleto", () => {
    const s = situacaoDoChecklist(checklist, new Set());
    expect(s.pendentes.map((n) => n.key)).toEqual(["cidade", "cnh", "obs"]);
    expect(s.obrigatoriosPendentes.map((n) => n.key)).toEqual(["cidade", "cnh"]);
    expect(s.skills).toEqual(["catalogo-apresentacao"]);
    expect(s.completo).toBe(false);
  });

  it("com os obrigatórios preenchidos: a OPCIONAL continua pendente (percorre o fluxo até o Fim)", () => {
    const s = situacaoDoChecklist(checklist, new Set(["cidade", "cnh"]));
    expect(s.pendentes.map((n) => n.key)).toEqual(["obs"]);
    // "Opcional" = pode ser esgotada sem travar, NÃO pode ser pulada. Antes
    // este caso esperava `completo: true` e o efeito medido (2026-09-18) foi que
    // estado/documentação nunca eram perguntados no fluxo Troca.
    expect(s.completo).toBe(false);
  });

  it("com tudo preenchido: sem pendentes", () => {
    const s = situacaoDoChecklist(checklist, new Set(["cidade", "cnh", "obs"]));
    expect(s.pendentes).toHaveLength(0);
    expect(s.completo).toBe(true);
  });

  it("pergunta sem resposta que atingiu o teto vira esgotada e não bloqueia", () => {
    const s = situacaoDoChecklist(checklist, new Set(), {
      tentativas: { cidade: 3, cnh: 3 },
      maxTentativas: 3,
    });
    // As esgotadas saem de `pendentes`; a opcional `obs` segue pendente (será
    // perguntada) — por isso `completo` ainda é false.
    expect(s.pendentes.map((n) => n.key)).toEqual(["obs"]);
    expect(s.esgotadas.map((n) => n.key)).toEqual(["cidade", "cnh"]);
    expect(s.completo).toBe(false);
  });

  it("com tudo preenchido OU esgotado: completo (esgotar a opcional não trava)", () => {
    const s = situacaoDoChecklist(checklist, new Set(["cidade", "cnh"]), {
      tentativas: { obs: 3 },
      maxTentativas: 3,
    });
    expect(s.pendentes).toHaveLength(0);
    expect(s.completo).toBe(true);
  });

  it("abaixo do teto continua pendente", () => {
    const s = situacaoDoChecklist(checklist, new Set(), {
      tentativas: { cidade: 2 },
      maxTentativas: 3,
    });
    expect(s.pendentes.map((n) => n.key)).toEqual(["cidade", "cnh", "obs"]);
    expect(s.esgotadas).toHaveLength(0);
    expect(s.completo).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Armazenamento do port (plano 2026-09-23, D1–D4): resposta em
// contacts.custom_fields, trilha em service_script_events SEM o valor,
// tentativas contadas da trilha, execução em 'collecting'.
// ─────────────────────────────────────────────────────────────────────────────

const ORG = "org-A";

function lista(nodes: Caixa[], _edges?: unknown): ChecklistDeAtendimento {
  const r = roteiroDe(nodes);
  return { passos: r.passos, ...(r.ao_finalizar !== undefined ? { aoFinalizar: r.ao_finalizar } : {}) };
}

function estadoCom(
  checklist: ChecklistDeAtendimento,
  valores: Record<string, string> = {},
  tentativas: Record<string, number> = {},
  // Padrão: toda pergunta já foi feita (o turno comum). `new Set()` = nenhuma.
  perguntasFeitas: ReadonlySet<string> = new Set(
    checklist.passos.flatMap((p) => (p.tipo === "pergunta" ? [p.key] : [])),
  ),
): EstadoDeAtendimento {
  return {
    execucao: {
      id: "enr-A",
      script_id: "ptr-A",
      version_id: "ver-A",
      contact_id: "ct",
      status: "collecting",
    },
    nomeDoFluxo: "Cadastro",
    checklist,
    valores,
    tentativas,
    perguntasFeitas,
    maxTentativas: 3,
    situacao: situacaoDoChecklist(checklist, new Set(Object.keys(valores)), { tentativas, maxTentativas: 3 }),
  };
}

/**
 * Dublê de `pg.Pool`: registra SQL/parâmetros; eventos com `idempotency_key`
 * repetida não entram (como o índice `idx_service_script_events_idem`).
 */
function poolFake(opts: { proximoGrafo?: Roteiro; contatoAnonimizado?: boolean } = {}) {
  const sqls: string[] = [];
  const params: unknown[][] = [];
  const chaves = new Set<string>();
  const query = async (sql: string, values: unknown[] = []) => {
    sqls.push(sql);
    params.push(values);
    if (/insert into service_script_events/.test(sql)) {
      const chave = values[5] as string | null;
      if (chave !== null) {
        if (chaves.has(chave)) return { rows: [], rowCount: 0 };
        chaves.add(chave);
      }
      return { rows: [], rowCount: 1 };
    }
    if (/update contacts/.test(sql)) return { rows: [], rowCount: opts.contatoAnonimizado ? 0 : 1 };
    if (/update service_script_runs/.test(sql)) return { rows: [], rowCount: 1 };
    if (/select p\.active_version_id, v\.definition/.test(sql) && opts.proximoGrafo) {
      return { rows: [{ active_version_id: "ver-B", definition: opts.proximoGrafo }], rowCount: 1 };
    }
    if (/insert into service_script_runs/.test(sql)) return { rows: [{ id: "enr-B" }], rowCount: 1 };
    return { rows: [], rowCount: 0 };
  };
  const eventos = () =>
    sqls
      .map((s, i) => ({ s, p: params[i]! }))
      .filter(({ s }) => /insert into service_script_events/.test(s))
      .map(({ p }) => ({ tipo: p[3] as string, payload: JSON.parse(p[4] as string) as Record<string, unknown> }));
  return { pool: { query } as unknown as pg.Pool, sqls, params, eventos };
}

const cidadeECnh = () =>
  lista(
    [trigger("t"), collect("c1", "cidade"), collect("c2", "cnh"), end("e")],
    [aresta("t", "c1"), aresta("c1", "c2"), aresta("c2", "e")],
  );

describe("valoresDoChecklist (a resposta mora em custom_fields)", () => {
  it("lê só as chaves do roteiro, como texto", () => {
    expect(
      valoresDoChecklist(cidadeECnh(), { cidade: "Campinas", cnh: true, link_site: "x", vazio: "" }),
    ).toEqual({ cidade: "Campinas", cnh: "true" });
  });

  it("campo que o contato JÁ tem não fica pendente — o roteiro não repergunta", () => {
    const c = cidadeECnh();
    const valores = valoresDoChecklist(c, { cidade: "Campinas" });
    const s = situacaoDoChecklist(c, new Set(Object.keys(valores)));
    expect(s.pendentes.map((n) => n.key)).toEqual(["cnh"]);
  });

  it("lixo em custom_fields não quebra (null, array)", () => {
    expect(valoresDoChecklist(cidadeECnh(), null)).toEqual({});
    expect(valoresDoChecklist(cidadeECnh(), [1, 2])).toEqual({});
  });
});

describe("processarInboundDoFluxo — gravação e trilha", () => {
  it("resposta do validador vai para custom_fields do contato, filtrada pela organização", async () => {
    const { pool, sqls, params } = poolFake();
    await processarInboundDoFluxo(pool, {
      organizationId: ORG,
      estado: estadoCom(cidadeECnh()),
      texto: "moro em Campinas",
      messageId: "m1",
      validacoes: [{ campo: "cidade", valor: "Campinas" }],
    });
    const i = sqls.findIndex((s) => /update contacts/.test(s));
    expect(i).toBeGreaterThanOrEqual(0);
    expect(sqls[i]).toMatch(/custom_fields = coalesce\(custom_fields, '\{\}'::jsonb\) \|\|/);
    expect(sqls[i]).toMatch(/where organization_id = \$1 and id = \$2/);
    expect(params[i]).toEqual([ORG, "ct", "cidade", "Campinas"]);
  });

  it("a TRILHA nunca carrega o valor respondido", async () => {
    const { pool, eventos } = poolFake();
    await processarInboundDoFluxo(pool, {
      organizationId: ORG,
      estado: estadoCom(cidadeECnh()),
      texto: "Campinas, e tenho CNH sim",
      messageId: "m1",
      validacoes: [
        { campo: "cidade", valor: "Campinas" },
        { campo: "cnh", valor: "true" },
      ],
    });
    const trilha = JSON.stringify(eventos());
    expect(eventos().map((e) => e.tipo)).toEqual([
      "roteiro_mensagem",
      "roteiro_resposta",
      "roteiro_resposta",
      "roteiro_concluido",
    ]);
    expect(trilha).not.toContain("Campinas");
    expect(trilha).not.toContain("valor");
  });

  it("mesma mensagem reprocessada (retry da fila) não grava nem conta de novo", async () => {
    const { pool, sqls } = poolFake();
    const args = {
      organizationId: ORG,
      estado: estadoCom(cidadeECnh()),
      texto: "ok",
      messageId: "m-repetida",
    };
    await processarInboundDoFluxo(pool, args);
    const depoisDoPrimeiro = sqls.length;
    const r = await processarInboundDoFluxo(pool, args);
    expect(r.concluiu).toBe(false);
    // Só a tentativa de reivindicar a mensagem — nada de tentativa nem gravação.
    expect(sqls.length - depoisDoPrimeiro).toBe(1);
  });

  it("aceno conta tentativa na PRIMEIRA pendente; desvio não conta", async () => {
    const aceno = poolFake();
    await processarInboundDoFluxo(aceno.pool, {
      organizationId: ORG,
      estado: estadoCom(cidadeECnh()),
      texto: "ok",
      messageId: "m1",
    });
    expect(aceno.eventos().map((e) => e.tipo)).toEqual(["roteiro_mensagem", "roteiro_tentativa"]);
    expect(aceno.eventos()[1]!.payload).toEqual({ campo: "cidade" });

    const desvio = poolFake();
    await processarInboundDoFluxo(desvio.pool, {
      organizationId: ORG,
      estado: estadoCom(cidadeECnh()),
      texto: "vocês abrem no sábado?",
      messageId: "m2",
    });
    expect(desvio.eventos().map((e) => e.tipo)).toEqual(["roteiro_mensagem", "roteiro_fora_do_fluxo"]);
  });

  it("contato anonimizado: nada é gravado nem dado como respondido", async () => {
    const { pool, eventos } = poolFake({ contatoAnonimizado: true });
    const r = await processarInboundDoFluxo(pool, {
      organizationId: ORG,
      estado: estadoCom(cidadeECnh()),
      texto: "Campinas",
      messageId: "m1",
      validacoes: [{ campo: "cidade", valor: "Campinas" }],
    });
    expect(r.concluiu).toBe(false);
    expect(eventos().map((e) => e.tipo)).toEqual(["roteiro_mensagem"]);
  });

  it("a última tentativa esgota a pergunta e fecha como exhausted", async () => {
    const c = lista([trigger("t"), collect("c1", "cidade"), end("e")], [aresta("t", "c1"), aresta("c1", "e")]);
    const { pool, sqls, params } = poolFake();
    const r = await processarInboundDoFluxo(pool, {
      organizationId: ORG,
      estado: estadoCom(c, {}, { cidade: 2 }),
      texto: "ok",
      messageId: "m1",
    });
    expect(r.concluiu).toBe(true);
    const i = sqls.findIndex((s) => /update service_script_runs/.test(s));
    expect(sqls[i]).toMatch(/status = 'completed'/);
    expect(sqls[i]).toMatch(/and status = 'collecting'/);
    expect(params[i]![2]).toBe("exhausted");
  });

  it("RESPOSTA TARDIA (#1130, @vgamkt): pergunta ESGOTADA aceita o valor que o validador leu", async () => {
    // `cidade` no teto (3 de 3) = esgotada; `cnh` segue pendente.
    const { pool, sqls, params, eventos } = poolFake();
    const estado = estadoCom(cidadeECnh(), {}, { cidade: 3 });
    expect(estado.situacao.esgotadas.map((n) => n.key)).toEqual(["cidade"]);

    await processarInboundDoFluxo(pool, {
      organizationId: ORG,
      estado,
      texto: "ah, eu moro em Campinas",
      messageId: "m1",
      validacoes: [{ campo: "cidade", valor: "Campinas" }],
    });

    const i = sqls.findIndex((s) => /update contacts/.test(s));
    expect(i, "o valor tardio precisa ser gravado no contato").toBeGreaterThanOrEqual(0);
    expect(params[i]).toEqual([ORG, "ct", "cidade", "Campinas"]);
    expect(eventos().map((e) => e.tipo)).toContain("roteiro_resposta");
  });

  it("controle: campo fora do roteiro continua descartado", async () => {
    const { pool, sqls } = poolFake();
    await processarInboundDoFluxo(pool, {
      organizationId: ORG,
      estado: estadoCom(cidadeECnh(), {}, { cidade: 3 }),
      texto: "meu cpf é 529.982.247-25",
      messageId: "m1",
      validacoes: [{ campo: "cpf", valor: "52998224725" }],
    });
    expect(sqls.some((s) => /update contacts/.test(s))).toBe(false);
  });

  it("tudo respondido fecha como converted, não 'Esgotado'", async () => {
    const c = lista([trigger("t"), collect("c1", "cidade"), end("e")], [aresta("t", "c1"), aresta("c1", "e")]);
    const { pool, sqls, params } = poolFake();
    await processarInboundDoFluxo(pool, {
      organizationId: ORG,
      estado: estadoCom(c),
      texto: "Campinas",
      messageId: "m1",
      validacoes: [{ campo: "cidade", valor: "Campinas" }],
    });
    const i = sqls.findIndex((s) => /update service_script_runs/.test(s));
    expect(params[i]![2]).toBe("converted");
  });
});

describe("finalizarFluxoDeAtendimento — encadeamento", () => {
  const fimCom = (ao: unknown) =>
    no({
      id: "e",
      type: "end",
      config: { outcome: "converted", ao_finalizar: ao } as Extract<Caixa, { type: "end" }>["config"],
    });
  const estadoFim = (ao: unknown) =>
    estadoCom(
      lista([trigger("t"), collect("c1", "cidade"), fimCom(ao)], [aresta("t", "c1"), aresta("c1", "e")]),
      { cidade: "Campinas" },
    );
  const grafoB = grafo([trigger("tB"), collect("cB", "outro"), end("eB")], [aresta("tB", "cB"), aresta("cB", "eB")]);

  it("encadeia o próximo roteiro em 'collecting', sem relógio, e registra encadeou", async () => {
    const { pool, sqls, eventos } = poolFake({ proximoGrafo: grafoB });
    const r = await finalizarFluxoDeAtendimento(pool, {
      organizationId: ORG,
      estado: estadoFim({ tipo: "proximo_fluxo", fluxo: "ptr-B" }),
    });
    expect(r.proximaExecucaoId).toBe("enr-B");
    const ins = sqls.find((s) => /insert into service_script_runs/.test(s))!;
    expect(ins).toMatch(/'collecting'/);
    expect(ins).not.toMatch(/next_eval_at/);
    expect(eventos().map((e) => e.tipo)).toEqual(["roteiro_concluido", "roteiro_iniciado", "roteiro_encadeou"]);
  });

  it("NÃO encadeia para si mesmo (laço sem fim)", async () => {
    const { pool, sqls } = poolFake({ proximoGrafo: grafoB });
    const r = await finalizarFluxoDeAtendimento(pool, {
      organizationId: ORG,
      estado: estadoFim({ tipo: "proximo_fluxo", fluxo: "ptr-A" }),
    });
    expect(r.proximaExecucaoId).toBeNull();
    expect(sqls.some((s) => /insert into service_script_runs/.test(s))).toBe(false);
  });
});

describe("montarResumoDoRoteiro (passa-bastão e tela, D4 — sem síntese por modelo)", () => {
  it("rótulo: valor na ordem das perguntas, e o que falta aparece marcado", () => {
    const resumo = montarResumoDoRoteiro({ nomeDoFluxo: "Cadastro", checklist: cidadeECnh(), valores: { cidade: "Campinas" } });
    expect(resumo).toBe('Roteiro "Cadastro" — cidade: Campinas; cnh: (não respondido)');
  });

  it("o bloco do turno leva o resumo anterior e não fala em ferramenta que não existe", () => {
    const e = { ...estadoCom(cidadeECnh()), notaAnterior: 'Roteiro "Cadastro" — cidade: Campinas' };
    const bloco = renderBlocoDeAtendimento(e);
    expect(bloco).toContain('Contexto do atendimento anterior: Roteiro "Cadastro" — cidade: Campinas');
    expect(bloco).not.toContain("flow_collect");
    expect(renderBlocoDeAtendimento(estadoCom(cidadeECnh()))).not.toContain("Contexto do atendimento anterior");
  });
});

describe("encerrarRoteirosVencidos (prazo, 0397)", () => {
  it("chama a função do banco com o lote e devolve quantos encerrou", async () => {
    const rpc = vi.fn(async () => ({ data: 3, error: null }));
    expect(await encerrarRoteirosVencidos({ rpc }, 50)).toBe(3);
    expect(rpc).toHaveBeenCalledWith("fn_encerrar_roteiros_vencidos", { p_limite: 50 });
  });

  it("erro do banco sobe — quem chama loga, não engole calado", async () => {
    const rpc = vi.fn(async () => ({ data: null, error: { message: "permission denied" } }));
    await expect(encerrarRoteirosVencidos({ rpc })).rejects.toThrow("permission denied");
  });
});

describe("pergunta que não foi feita (revisão adversarial do PR 2)", () => {
  const cnh = () =>
    lista(
      [trigger("t"), no({ id: "c1", type: "collect", config: { key: "tem_cnh", label: "Tem CNH", type: "boolean", required: true, permite_correcao: true } }), end("e")],
      [aresta("t", "c1"), aresta("c1", "e")],
    );

  it('"sim" sem a pergunta feita: nem resposta, nem tentativa', async () => {
    const { pool, sqls, eventos } = poolFake();
    const r = await processarInboundDoFluxo(pool, {
      organizationId: ORG,
      estado: estadoCom(cnh(), {}, {}, new Set()),
      texto: "sim",
      messageId: "m1",
    });
    expect(r.concluiu).toBe(false);
    expect(sqls.some((q) => /update contacts/.test(q))).toBe(false);
    expect(eventos().map((e) => e.tipo)).toEqual(["roteiro_mensagem"]);
  });

  it('com a pergunta feita, o mesmo "sim" responde', async () => {
    const { pool, sqls } = poolFake();
    await processarInboundDoFluxo(pool, { organizationId: ORG, estado: estadoCom(cnh()), texto: "sim", messageId: "m1" });
    expect(sqls.some((q) => /update contacts/.test(q))).toBe(true);
  });
});


// #1130 (@vgamkt), decisão do doc 69 (b): cada roteiro escolhe se recomeça para
// quem já o concluiu; o padrão é NÃO. Antes, repetir a palavra-gatilho reabria
// um cadastro já respondido.
describe("roteiro já concluído: recomeça só se o roteiro permitir", () => {
  const grafoCom = (extra: Partial<Roteiro> = {}): Roteiro =>
    roteiroDe([collect("c1", "cidade"), end("e")], extra);

  it("regra pura: padrão não recomeça; `pode_recomecar` libera; quem nunca concluiu sempre começa", () => {
    expect(podeComecarParaOContato({}, false)).toBe(true);
    expect(podeComecarParaOContato({}, true)).toBe(false);
    expect(podeComecarParaOContato({ ...grafoCom() }, true)).toBe(false);
    expect(podeComecarParaOContato({ ...grafoCom({ pode_recomecar: true }) }, true)).toBe(true);
  });

  function bancoDoGatilho(linhas: Array<{ id: string; nome: string; definition: Roteiro; ja_concluiu: boolean }>) {
    const chamadas: Array<{ sql: string; params: unknown[] }> = [];
    const pool = {
      query: async (sql: string, params: unknown[] = []) => {
        chamadas.push({ sql, params });
        return { rows: linhas, rowCount: linhas.length };
      },
    } as unknown as pg.Pool;
    return { pool, chamadas };
  }

  it("gatilho: o roteiro concluído sai da disputa e a palavra vai para o outro", async () => {
    const { pool, chamadas } = bancoDoGatilho([
      { id: "cadastro", nome: "Cadastro", definition: grafoCom({ gatilhos: ["quero"] }), ja_concluiu: true },
      { id: "agenda", nome: "Agenda", definition: grafoCom({ gatilhos: ["quero"] }), ja_concluiu: false },
    ]);
    const r = await escolherFluxoPeloGatilho(pool, { organizationId: ORG, contactId: "ct-1", texto: "quero" });
    expect(r?.id).toBe("agenda");
    // O "já concluiu" é do CONTATO desta mensagem, na organização dela.
    expect(chamadas[0]!.params).toEqual([ORG, "ct-1"]);
    expect(chamadas[0]!.sql).toMatch(/e\.contact_id = \$2/);
    expect(chamadas[0]!.sql).toMatch(/e\.status = 'completed'/);
    // ...e do MESMO roteiro: sem isto, concluir QUALQUER roteiro tiraria todos da disputa.
    expect(chamadas[0]!.sql).toMatch(/e\.script_id = p\.id/);
  });

  it("gatilho: com `pode_recomecar`, o roteiro concluído volta a ganhar a palavra", async () => {
    const { pool } = bancoDoGatilho([
      { id: "agenda", nome: "Agenda", definition: grafoCom({ gatilhos: ["agendar"], pode_recomecar: true }), ja_concluiu: true },
    ]);
    const r = await escolherFluxoPeloGatilho(pool, { organizationId: ORG, contactId: "ct-1", texto: "quero agendar" });
    expect(r?.id).toBe("agenda");
  });

  function bancoDoInicio(linha: { definition: Roteiro; ja_concluiu: boolean }) {
    const sqls: string[] = [];
    const params: unknown[][] = [];
    const pool = {
      query: async (sql: string, p: unknown[] = []) => {
        sqls.push(sql);
        params.push(p);
        if (/select p\.active_version_id, v\.definition/.test(sql)) {
          return { rows: [{ active_version_id: "ver-1", ...linha }], rowCount: 1 };
        }
        if (/insert into service_script_runs/.test(sql)) return { rows: [{ id: "enr-1" }], rowCount: 1 };
        return { rows: [], rowCount: 1 };
      },
    } as unknown as pg.Pool;
    return { pool, sqls, params };
  }

  for (const origem of ["gatilho", "roteador", "encadeamento"] as const) {
    it(`início por ${origem}: contato que já concluiu NÃO recomeça no padrão`, async () => {
      const { pool, sqls, params } = bancoDoInicio({ definition: grafoCom(), ja_concluiu: true });
      const r = await iniciarFluxoDeAtendimento(pool, {
        organizationId: ORG,
        contactId: "ct-1",
        roteiroId: "ptr-1",
        origem,
      });
      expect(r).toBeNull();
      expect(sqls.some((s) => /insert into service_script_runs/.test(s))).toBe(false);
      expect(params[0]).toEqual([ORG, "ptr-1", "ct-1"]);
      expect(sqls[0]).toMatch(/e\.script_id = p\.id/);
    });
  }

  it("início: com `pode_recomecar`, recomeça", async () => {
    const { pool } = bancoDoInicio({ definition: grafoCom({ pode_recomecar: true }), ja_concluiu: true });
    const r = await iniciarFluxoDeAtendimento(pool, {
      organizationId: ORG,
      contactId: "ct-1",
      roteiroId: "ptr-1",
      origem: "gatilho",
    });
    expect(r).toBe("enr-1");
  });

  it("início: quem nunca concluiu começa, no padrão", async () => {
    const { pool } = bancoDoInicio({ definition: grafoCom(), ja_concluiu: false });
    const r = await iniciarFluxoDeAtendimento(pool, {
      organizationId: ORG,
      contactId: "ct-1",
      roteiroId: "ptr-1",
      origem: "gatilho",
    });
    expect(r).toBe("enr-1");
  });

  // Revisão da 2ª rodada: apagar `e.script_id = p.id` do `jaConcluiuSql` deixava
  // a suíte verde. O dublê abaixo guarda a tabela de enrollments e calcula o
  // `ja_concluiu` aplicando SÓ os predicados que o SQL escreve — sem o do
  // roteiro, o A recém-concluído conta como "B já concluído" e B é recusado.
  it("encadeamento A→B: B começa com A concluído (B sem `pode_recomecar`)", async () => {
    const enrollments = [{ id: "enr-A", script_id: "ptr-A", contact_id: "ct", status: "collecting" }];
    const grafoB = grafo([trigger("tB"), collect("cB", "outro"), end("eB")], [aresta("tB", "cB"), aresta("cB", "eB")]);
    const sqls: string[] = [];
    const query = async (sql: string, v: unknown[] = []) => {
      sqls.push(sql);
      if (/update service_script_runs/.test(sql)) {
        for (const e of enrollments) if (e.id === v[1] && e.status === "collecting") e.status = "completed";
        return { rows: [], rowCount: 1 };
      }
      if (/select p\.active_version_id, v\.definition/.test(sql)) {
        const [, pointer, contato] = v;
        const ja_concluiu = enrollments.some(
          (e) =>
            (!/e\.script_id = p\.id/.test(sql) || e.script_id === pointer) &&
            (!/e\.contact_id = \$3/.test(sql) || e.contact_id === contato) &&
            (!/e\.status = 'completed'/.test(sql) || e.status === "completed"),
        );
        return { rows: [{ active_version_id: "ver-B", definition: grafoB, ja_concluiu }], rowCount: 1 };
      }
      if (/insert into service_script_runs/.test(sql)) return { rows: [{ id: "enr-B" }], rowCount: 1 };
      return { rows: [], rowCount: 1 };
    };
    const fimParaB = no({
      id: "e",
      type: "end",
      config: {
        outcome: "converted",
        ao_finalizar: { tipo: "proximo_fluxo", fluxo: "ptr-B" },
      } as Extract<Caixa, { type: "end" }>["config"],
    });
    const r = await finalizarFluxoDeAtendimento({ query } as unknown as pg.Pool, {
      organizationId: ORG,
      estado: estadoCom(lista([trigger("t"), collect("c1", "cidade"), fimParaB], [aresta("t", "c1"), aresta("c1", "e")]), {
        cidade: "Campinas",
      }),
    });
    expect(enrollments[0]!.status).toBe("completed");
    expect(r.proximaExecucaoId).toBe("enr-B");
    expect(sqls.some((s) => /insert into service_script_runs/.test(s))).toBe(true);
  });
});
