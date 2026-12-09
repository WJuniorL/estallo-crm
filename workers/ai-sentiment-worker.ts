/**
 * ai-sentiment-worker — classifies the sentiment of inbound messages.
 *
 * Consumes `message.received` events (parallel to ai-response-worker).
 * Uses `anthropic/claude-haiku-4-5` via Vercel AI Gateway with generateObject
 * and a strict Zod schema so the result is always typed.
 *
 * Design principles (CLAUDE.md):
 * - Service-role admin client bypasses RLS → EVERY query filters `organization_id`
 *   programmatically from the trusted event_log row, never from user input.
 * - Any failure is swallowed (try/catch global) so the bot path in
 *   ai-response-worker keeps running unaffected.
 * - `console.log` is forbidden — only `console.warn`/`console.error` with prefix.
 */

import { generateObject, type LanguageModel } from "ai";
import { z } from "zod";

import { resolverAgenteDaConversa } from "@/lib/ai/agents/agente-da-conversa";
import { agenteAtende, precisaRecuperarLegado } from "@/lib/ai/agents/no-ar";
import { podeGastarComIa } from "@/lib/ai/budget/pode-gastar";
import { computeCost } from "@/lib/ai/cost";
import { CHAVES_DO_CLIMA, type MotorDoClima } from "@/lib/ai/clima/metadados";
import { decidirElegibilidadeDaConversaViaSupabase } from "@/lib/ai/elegibilidade/consulta-supabase";
import { ttlDaAutorizacaoMs, type DecisaoDeElegibilidade } from "@/lib/ai/elegibilidade/gate";
import { DEFAULT_CLASSIFIER_MODEL } from "@/lib/ai/gateway";
import { resolverModeloDoPonto } from "@/lib/ai/gateway-binding";
import { logInvocation, type LogInvocationInput } from "@/lib/ai/log-invocation";
import { DEFAULT_SENTIMENT_THRESHOLD, SENTIMENT_SYSTEM_PROMPT } from "@/lib/ai/prompts/sentiment";
import type { EventRow } from "@/lib/event-log/dispatcher";
import { MENSAGEM_REDIGIDA } from "@/lib/lgpd/cascata";
import { logger } from "@/lib/logger";
import { createAdminClient } from "@/lib/supabase/admin";

const SENTIMENT_MODEL = DEFAULT_CLASSIFIER_MODEL; // "anthropic/claude-haiku-4-5"
const CLASSIFY_TIMEOUT_MS = 5_000;

// As descrições NÃO são decoração: viram o JSON Schema da ferramenta que o
// provider manda ao modelo. Sem elas o `.max(100)` existia só no validador — o
// modelo nunca ficava sabendo do limite e escrevia 223, 297, 340 caracteres
// (medido com mensagens reais desta instalação). Com a descrição, o mesmo
// conjunto caiu para 59–102.
//
// O teto do Zod é FOLGADO de propósito. Modelo não conta caractere: mesmo
// avisado, uma amostra bateu 102. Reprovar a classificação inteira por 2
// caracteres a mais seria péssimo negócio — ainda mais porque
// `reasoning_short` é DESCARTADO (só `sentiment_score` e a latência vão para
// messages.metadata). Ele existe para o modelo raciocinar antes de pontuar,
// não para ser guardado. A descrição segura a verbosidade (e o custo); o teto
// só impede resposta absurda.
const sentimentSchema = z.object({
  sentiment_score: z
    .number()
    .min(0)
    .max(1)
    .describe("0 = muito negativo, 0.5 = neutro, 1 = muito positivo"),
  reasoning_short: z
    .string()
    .max(280)
    .describe("Justificativa curta da nota, em NO MÁXIMO 100 caracteres"),
});

export interface SentimentResult {
  skipped: boolean;
  reason?: string;
  sentiment_score?: number;
}

export async function processSentiment(event: EventRow): Promise<SentimentResult> {
  try {
    const messageId =
      (event.payload?.["message_id"] as string | undefined) ?? event.entity_id ?? null;
    const conversationId = (event.payload?.["conversation_id"] as string | undefined) ?? null;
    if (!messageId) {
      return { skipped: true, reason: "missing_message_id" };
    }

    const admin = createAdminClient();

    // ── Load message (programmatic org filter) ────────────────────────────
    const { data: message, error: msgErr } = await admin
      .from("messages")
      .select("id, body, direction, conversation_id, organization_id, metadata, created_at")
      .eq("id", messageId)
      .eq("organization_id", event.organization_id)
      .maybeSingle();

    if (msgErr || !message) {
      return { skipped: true, reason: "message_not_found" };
    }

    // ── Guard: inbound only ───────────────────────────────────────────────
    if (message.direction !== "inbound") {
      return { skipped: true, reason: "not_inbound" };
    }

    // ── Guard: non-empty body ─────────────────────────────────────────────
    const body = (message.body ?? "").trim();
    if (!body) {
      return { skipped: true, reason: "empty_body" };
    }

    // ── Guard: elegibilidade da IA ────────────────────────────────────────
    // Os efeitos deste worker são o handoff por sentimento (`ai.sentiment_alert`
    // → `triggerHandoff`) e os pedidos do cliente. Com `!permite` os dois são
    // nada: `triggerHandoff` recusa pela MESMA régua (orchestrator.ts, "GATE DE
    // ELEGIBILIDADE") e `perguntarOsPedidosDoCliente` devolve `null` sem
    // `iaPodeResponder`. Classificar seria pagar o modelo por um alerta que
    // ninguém consome — conversa com uma pessoa, silenciada, contato passado a
    // humano, trava da lista. Fail-closed: erro de leitura → pula.
    const convIdParaGate = conversationId ?? (message.conversation_id as string | null);
    let elegib: DecisaoDeElegibilidade | null = null;
    if (convIdParaGate) {
      try {
        elegib = await decidirElegibilidadeDaConversaViaSupabase(admin, {
          organizationId: event.organization_id,
          conversationId: convIdParaGate,
          agora: new Date(),
          ttlMs: ttlDaAutorizacaoMs(process.env),
        });
        if (elegib !== null && !elegib.permite) {
          return { skipped: true, reason: `nao_elegivel_para_ia:${elegib.motivo}` };
        }
      } catch {
        return { skipped: true, reason: "elegibilidade_indeterminada" };
      }
    }

    // ── Qual agente atende ESTA conversa? ─────────────────────────────────
    //
    // Antes, a resposta era "o primeiro da organização que atende", ordenado por
    // `is_default` e depois `created_at` — e a conversa que disparou o evento não
    // entrava na consulta em lugar nenhum. Com um agente só, certo por acidente.
    // Com dois, o limiar em vigor passava a depender da ORDEM DE CRIAÇÃO: numa
    // clínica, cliente triste é sinal de problema; numa assistência técnica, é o
    // cliente normal. O mesmo limiar erra nos dois sentidos, e quem configurou o
    // campo do agente B ficava vendo o comportamento do agente A sem pista
    // nenhuma na tela — os dois campos existem, os dois aceitam valor, e um
    // deles não fazia nada. (issue #486)
    const { data: conversa } = await admin
      .from("conversations")
      .select("id, channel_session_id, active_ai_agent_id, contact_id, is_group")
      .eq("id", message.conversation_id)
      .eq("organization_id", event.organization_id)
      .maybeSingle();

    // As versões PUBLICADAS ligadas ao número em que a conversa acontece — é
    // quem de fato responde ao cliente por aquela sessão. `null` (não consegui
    // consultar) e `[]` (consultei, não há) levam ao mesmo desfecho na régua,
    // mas quem lê o log precisa distinguir os dois.
    let versoesPublicadasNaSessao: string[] | null = null;
    if (conversa?.channel_session_id) {
      const { data: versoes } = await admin
        .from("ai_agent_versions")
        .select("id, channel_session_id, status")
        .eq("organization_id", event.organization_id)
        .eq("channel_session_id", conversa.channel_session_id)
        .eq("status", "published");
      versoesPublicadasNaSessao = (versoes ?? []).map((v) => v.id as string);
    }

    const { data: candidatos } = await admin
      .from("ai_agents")
      .select(
        "id, config, kind, is_active, paused_at, published_version_id, archived_at, priority, created_at",
      )
      .eq("organization_id", event.organization_id)
      .is("archived_at", null);

    // ── Guard: há automático no ar? ───────────────────────────────────────
    // Sem nenhum agente atendendo (todos pausados/despublicados), não há o que
    // passar de bot para humano: o handoff por sentimento mandava ao cliente
    // "não há atendente disponível… sua conversa entrou na fila" enquanto a
    // equipe já respondia pelo celular. Medido numa VPS em set/2026: 3 avisos
    // assim com os três agentes pausados, e o classificador seguia cobrando
    // cada mensagem recebida. Mesma régua de `resolverAgenteDaConversa`.
    if (!(candidatos ?? []).some((c) => agenteAtende(c) || precisaRecuperarLegado(c))) {
      return { skipped: true, reason: "nenhum_agente_no_ar" };
    }

    // ── O modelo do clima, depois das guardas baratas ─────────────────────
    // Três leituras e uma decifragem: fica atrás de tudo que pula sem ele.
    //
    // Sem portão de `.env` na frente: `isAiGatewayConfigured()` só olhava três
    // variáveis de ambiente e barrava a chave colada pela tela (IA ›
    // Credenciais) e a OpenAI. Quem sabe se existe modelo é o resolver abaixo,
    // que devolve `null` quando nada existe.
    //
    // Passar SENTIMENT_MODEL como string cai no gateway da Vercel mesmo sem
    // chave (plano anônimo) e devolve "Unauthenticated ... Configure
    // AI_GATEWAY_API_KEY" — o que quebrava este worker em toda instalação que
    // só tem ANTHROPIC_API_KEY, ou seja, o padrão do install.sh. O resolver
    // devolve o provider certo para a chave que existir.
    // O painel de provedores manda AQUI também. Sem esta linha, a tela
    // oferecia "Medir o clima da conversa", aceitava a escolha e dizia
    // "salvo" — e este worker seguia usando o modelo padrão. Botão que não
    // controla nada é pior que botão ausente: gasta a confiança de quem clicou.
    // O id padrão é da Anthropic: numa empresa que atende pela OpenAI, Google
    // ou DeepSeek sem modelo escolhido para o clima, ninguém o executa, e o
    // clima ficava mudo enquanto o painel dizia "Usando o padrão da
    // organização". A queda para o padrão da organização é o que torna isso
    // verdade.
    const resolvido = await resolverModeloDoPonto(
      "sentiment_classify",
      event.organization_id,
      SENTIMENT_MODEL,
      { naFaltaUsarOPadraoDaOrganizacao: true },
    );

    // Sem IA de linguagem não há quem meça.
    if (!resolvido) {
      return { skipped: true, reason: "ai_gateway_key_missing" };
    }

    const { agente: agent, motivo: motivoDoAgente } = resolverAgenteDaConversa(
      candidatos ?? [],
      conversa
        ? {
            active_ai_agent_id: conversa.active_ai_agent_id as string | null,
            versoesPublicadasNaSessao,
          }
        : null,
    );

    // Sem agente resolvido, o padrão do PRODUTO — nunca o limiar do vizinho.
    // Chutar a configuração de outro agente é o defeito de novo, agora com cara
    // de configuração deliberada.
    const agentConfig = (agent?.config as Record<string, unknown> | null) ?? {};
    const threshold =
      typeof agentConfig["sentiment_threshold"] === "number"
        ? agentConfig["sentiment_threshold"]
        : DEFAULT_SENTIMENT_THRESHOLD;

    const comum = {
      organization_id: event.organization_id,
      // `null`, não `""` (issue #160): o worker roda mesmo sem agente ativo — lê
      // o agente só para o threshold e cai no default —, e string vazia numa
      // coluna uuid fazia o insert de auditoria falhar em silêncio. O custo
      // existe; a linha precisa entrar.
      agent_id: agent?.id ?? null,
      conversation_id: conversationId ?? message.conversation_id ?? null,
      message_id: messageId,
      invocation_kind: "sentiment_classify",
    } satisfies Partial<LogInvocationInput>;

    // ── O teto de gasto de IA, ANTES de qualquer chamada paga ─────────────
    //
    // Este worker roda a cada mensagem recebida e não passa pelo seam do engine
    // nem pelo guard do caminho legado — os dois lugares onde o teto vinculava.
    // Com a organização em "parar a IA" e o teto estourado, o turno ia para a
    // fila humana e o clima seguia cobrando cada mensagem. A pergunta é a MESMA
    // decisão pura dos outros dois (`podeGastarComIa` → `decidirOrcamento`):
    // "só avisar" e "desligado" seguem; só o veredito `bloquear` pula.
    //
    // Aqui, e não mais abaixo, porque daqui para baixo TUDO é pago. E depois
    // dos guards baratos
    // (mensagem, direção, elegibilidade, agente no ar), para a leitura do
    // orçamento não rodar à toa em mensagem que nem seria classificada.
    // Pular não deixa linha em `llm_calls` — não houve chamada —, e o motivo
    // fica no resultado do consumidor do event_log e no log.
    const orcamento = await podeGastarComIa(event.organization_id, "sentiment_classify");
    if (!orcamento.pode) {
      logger.info("[ai-sentiment-worker] clima não medido: teto de gasto de IA atingido", {
        organization_id: event.organization_id,
        message_id: messageId,
        gasto_cents: orcamento.gastoCents,
        teto_cents: orcamento.tetoCents,
      });
      return { skipped: true, reason: "orcamento_de_ia_estourado" };
    }

    // ── A medição ─────────────────────────────────────────────────────────
    //
    // Houve uma segunda camada de opinião ao lado desta, que media o clima em
    // paralelo e às vezes decidia no lugar da IA de linguagem; ela saiu do
    // produto em 09/12/2026 (migration 0726). Sobrou o caminho de sempre, e com
    // ele a simplificação: falha da medição é falha do clima, sem reserva —
    // porque não há mais quem seja reserva de quem.
    const inicio = Date.now();
    let medido: Awaited<ReturnType<typeof classificarComLlm>>;
    try {
      medido = await classificarComLlm(resolvido.model, body);
    } catch (err) {
      // A FALHA também vira linha em `llm_calls`. A 0128 fez isso para o seam do
      // agent-engine, e este worker não passa por lá — então, até aqui, escolher
      // no painel um modelo que não existe fazia toda classificação falhar sem
      // deixar rastro nenhum: a tela de Execuções, cuja razão de existir é
      // responder "por que falhou", não mostrava nada para este ponto, com o
      // painel dizendo que estava configurado.
      logInvocation({
        ...comum,
        model: resolvido.modelId,
        prompt_tokens: 0,
        completion_tokens: 0,
        latency_ms: Date.now() - inicio,
        cost_cents: 0,
        finish_reason: "error",
        error_payload: { message: err instanceof Error ? err.message : String(err) },
      });
      // O `throw` mantém o desfecho de antes — quem decide o retorno continua
      // sendo o catch global, que nunca derruba o bot.
      throw err;
    }

    const latenciaMs = Date.now() - inicio;
    logInvocation({
      ...comum,
      model: resolvido.modelId,
      prompt_tokens: medido.promptTokens,
      completion_tokens: medido.completionTokens,
      latency_ms: latenciaMs,
      cost_cents: await computeCost({
        model: resolvido.modelId,
        promptTokens: medido.promptTokens,
        completionTokens: medido.completionTokens,
      }),
      finish_reason: null,
    });
    const decisao: { score: number; engine: MotorDoClima; latenciaMs: number } = {
      score: medido.score,
      engine: "llm",
      latenciaMs,
    };

    // ── Merge sentiment into messages.metadata ────────────────────────────
    const existingMetadata = (message.metadata as Record<string, unknown> | null) ?? {};
    const updatedMetadata = {
      ...existingMetadata,
      [CHAVES_DO_CLIMA.nota]: decisao.score,
      sentiment_latency_ms: decisao.latenciaMs,
      [CHAVES_DO_CLIMA.motor]: decisao.engine,
      // O limiar COM O QUAL esta nota foi cortada (#2219): é o do agente da
      // conversa, e não o default. Sem gravá-lo, um agente em 0,1 tinha a
      // conta dele medida contra 0,3. Vai junto com a nota (não só no
      // alerta) porque as mensagens ACIMA do limiar também importam, e são
      // justamente as que o alerta não emite.
      [CHAVES_DO_CLIMA.limiar]: threshold,
    };

    const { error: updateErr } = await admin
      .from("messages")
      .update({ metadata: updatedMetadata })
      .eq("id", messageId)
      .eq("organization_id", event.organization_id)
      // Mesma guarda LGPD do media-derive-worker (#1991): `updatedMetadata`
      // parte da foto lida antes da classificação, e a anonimização que rodar
      // nesse meio tempo zera `metadata` — regravá-la devolveria o dado
      // apagado, mais a nota derivada, a uma mensagem já redigida.
      .filter("body", "isdistinct", MENSAGEM_REDIGIDA);

    if (updateErr) {
      console.warn("[ai-sentiment-worker] metadata update failed", {
        message_id: messageId,
        error: updateErr.message,
      });
    }

    // ── Emit alert if below threshold ────────────────────────────────────
    if (decisao.score < threshold) {
      const { error: emitErr } = await admin.rpc(
        "emit_event" as never,
        {
          p_event_type: "ai.sentiment_alert",
          p_entity_kind: "message",
          p_entity_id: messageId,
          p_payload: {
            message_id: messageId,
            conversation_id: conversationId ?? message.conversation_id ?? null,
            [CHAVES_DO_CLIMA.nota]: decisao.score,
            /** Qual motor mediu. A passagem para humano lê daqui. */
            [CHAVES_DO_CLIMA.motor]: decisao.engine,
          },
          // `agent_id` e `motivo` viajam com o alerta porque o limiar é o número
          // que decidiu emiti-lo: sem eles, "por que este alerta saiu?" recomeça
          // do zero, e foi essa ausência que deixou o defeito da #486 invisível
          // pela tela — os dois campos existiam e um não fazia nada.
          p_metadata: {
            source: "ai-sentiment-worker",
            threshold,
            agent_id: agent?.id ?? null,
            agente_resolvido_por: motivoDoAgente,
          },
          p_organization_id: event.organization_id,
        } as never,
      );

      if (emitErr) {
        console.warn("[ai-sentiment-worker] ai.sentiment_alert emit failed", {
          message_id: messageId,
          error: emitErr.message,
        });
      }
    }

    return { skipped: false, sentiment_score: decisao.score };
  } catch (err) {
    // Global catch: NEVER throw — must not break the bot path.
    console.warn("[ai-sentiment-worker] sentiment_classify_failed", {
      event_id: event.id,
      error: err instanceof Error ? err.message : String(err),
    });
    return { skipped: true, reason: "classify_failed" };
  }
}

async function classificarComLlm(
  model: LanguageModel,
  body: string,
): Promise<{ score: number; promptTokens: number; completionTokens: number }> {
  const abortController = new AbortController();
  const timeout = setTimeout(() => abortController.abort(), CLASSIFY_TIMEOUT_MS);
  try {
    const generated = await generateObject({
      model,
      schema: sentimentSchema,
      system: SENTIMENT_SYSTEM_PROMPT,
      prompt: body,
      temperature: 0,
      // 80 era pequeno demais e nunca tinha sido exercitado (o worker morria
      // antes, na autenticação). `generateObject` com Anthropic usa modo
      // FERRAMENTA: o JSON vai dentro de um tool_use, que custa bem mais que
      // texto puro. Medido com mensagens reais desta instalação: 2 de 3
      // paravam em `stop_reason: max_tokens` com o JSON cortado no meio —
      // daí o "No object generated: response did not match schema", que
      // parecia erro de esquema e era truncamento. Pico observado: 146 sem
      // as descrições, 84 com elas. 256 dá folga sem virar cheque em branco.
      maxOutputTokens: 256,
      abortSignal: abortController.signal,
    });
    const usage = generated.usage as
      | { inputTokens?: number; outputTokens?: number; promptTokens?: number; completionTokens?: number }
      | undefined;
    return {
      score: generated.object.sentiment_score,
      promptTokens: usage?.inputTokens ?? usage?.promptTokens ?? 0,
      completionTokens: usage?.outputTokens ?? usage?.completionTokens ?? 0,
    };
  } finally {
    clearTimeout(timeout);
  }
}

