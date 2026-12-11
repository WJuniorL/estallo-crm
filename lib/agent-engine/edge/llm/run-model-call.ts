import { guardServiceTools } from "@/lib/atendimento/fronteira-server";
/**
 * SEAM ÚNICO de chamada de modelo: TODA chamada de LLM do harness passa por
 * runModelCall — agente, classificadores auxiliares e compaction usam esta MESMA
 * função (nenhum call site instancia provider).
 *
 * Por chamada: pega o motor e a chave da PLATAFORMA (`lib/ai/modelo-da-plataforma.ts`)
 * e os params/teto da org → checa o budget mensal ANTES de sair byte para o
 * provider → generateText do AI SDK → grava usage/custo em llm_calls, com o
 * modelo real. A chave nunca entra em prompt, tool result ou log.
 *
 * Shape do usage: `LanguageModelUsage` (node_modules/ai/dist/index.d.ts):
 * inputTokens/outputTokens totais + inputTokenDetails.{cacheReadTokens,
 * cacheWriteTokens}. Validado no ai@7 via scripts/smoke-llm.sh (modelo real) —
 * upgrade de major re-valida esses paths pelo mesmo gate (regra dura 16).
 */
import { generateText, stepCountIs, type ModelMessage, type ToolSet } from 'ai';
import type pg from 'pg';
import { z } from 'zod';

import { scrubMessage } from '@/lib/sentry/scrub';
import { identificarConteudoBloqueado } from './conteudo-bloqueado';

import type { Logger } from '../../obs/logger';
import {
  resolveOrgLlmConfig,
  type LlmEdgeConfig,
  type OrcamentoDaOrg,
  type OrgLlmConfig,
  type OrigemDaChaveLlm,
} from './credentials';
import {
  AVISO_CORPO,
  AVISO_TITULO,
  BLOQUEIO_TITULO,
  CORPO_TETO_DO_PLANO,
  corpoDoBloqueio,
  decidirOrcamento,
  decidirTetoDoPlano,
  lerTetoDoPlano,
  MOTIVO_TETO_DO_PLANO,
  TITULO_TETO_DO_PLANO,
  normalizarModoDeOrcamento,
  LIMIAR_PADRAO_PCT,
  SQL_ORCAMENTO,
  type ChaveDeOrcamento,
} from './orcamento';
import { costCents } from './pricing';
import { barradaPeloAntiLoop, chaveDeCoins, cobraCoins, decidirSaldoDeCoins, SQL_SALDO_DE_COINS } from '../../../otis/gate';
import { coinsDaChamada } from '../../../otis/precos';
import { chaveDeOrcamentoDaInstalacao } from '../../../instalacao/comportamento';
import { cobrancaLigadaComMemo } from '../../../instalacao/modulos';
import { createDefaultRegistry, type ProviderRegistry } from './providers';
import { buildStablePrefix } from './stable-prefix';

// Call sites FORA da camada importam os tipos daqui — nunca de 'ai' direto
// (o seam é a única porta). `tool` idem: é como o agente define ToolSet sem
// tocar no SDK.
export { tool } from 'ai';
export type { ModelMessage, ToolSet } from 'ai';
export type { LlmEdgeConfig } from './credentials';
export { llmEdgeConfigFromEnv, LlmNotConfiguredError } from './credentials';

/** Teto mensal da org esgotado — runs recusados ANTES do provider (zero tokens). */
export class LlmBudgetExceededError extends Error {
  override readonly name = 'llm_budget_exceeded';
  /**
   * Veto PERMANENTE de negócio, não incidente de sistema — tentar de novo daqui
   * a um minuto dá o mesmo resultado, porque o gasto não diminui sozinho.
   *
   * Quem lê isto é a fila (`workers/agent-worker/main.ts`), para mandar o job
   * ao `cancelJob` em vez do `failJob`: sem isso, um bloqueio produz N conversas
   * × `max_attempts` tentativas e N alertas CRÍTICOS `job_dead` sem dedup,
   * afogando o único `budget_exceeded` — que é o alerta que explica. O
   * REPONTAMENTO da fila é da onda seguinte; o rótulo entra aqui, com o erro.
   */
  readonly terminal = true;
  /** `motivo` só muda no teto do PLANO (`MOTIVO_TETO_DO_PLANO`); o padrão é o do orçamento da org. */
  constructor(
    motivo = 'orçamento mensal de IA da organização atingido — chamada recusada antes de sair byte para o provedor; ajuste o teto em Uso de IA › Orçamento, desligue a proteção, ou aguarde a virada do mês (agent_inbox_items kind=budget_exceeded)',
  ) {
    super(motivo);
  }
}

/**
 * Faltam Otis Coins (`OTIS_COINS_ENFORCEMENT=bloquear`). Herda do teto de gasto
 * para quem já trata aquela recusa (mídia, propostas, fila) tratar esta igual.
 * A exceção é o handoff por orçamento (`comHandoffSeOrcamentoAcabar`), que não a
 * pega: o que acontece com a conversa sem saldo é regra própria.
 */
export class OtisSaldoInsuficienteError extends LlmBudgetExceededError {
  constructor() {
    super('saldo de Otis Coins insuficiente — chamada recusada antes de sair byte para o provedor (agent_inbox_items kind=otis_coins_zerado)');
  }
}

/**
 * O teto anti-loop recusou. Herda da falta de coins porque o efeito é o mesmo:
 * a conversa já foi para a fila humana, sem trava no contato e sem mensagem ao
 * cliente, e o handoff por orçamento não a pega.
 */
export class OtisAntiLoopError extends OtisSaldoInsuficienteError {
  constructor() {
    super();
    this.message = 'teto anti-loop de uso automático — chamada recusada antes de sair byte para o provedor (agent_inbox_items kind=otis_anti_loop)';
  }
}

/** Provider da config sem entrada no registry — erro de config, nunca fallback. */
export class LlmProviderUnknownError extends Error {
  override readonly name = 'llm_provider_unknown';
  constructor() {
    super('a inteligência artificial desta instalação está mal configurada — avise o administrador da plataforma');
  }
}


// Whitelist de params da org (jsonb livre no DB → só o que o seam entende passa).
const paramsSchema = z
  .object({
    temperature: z.number().optional(),
    topP: z.number().optional(),
    topK: z.number().int().optional(),
    maxOutputTokens: z.number().int().positive().optional(),
  })
  .passthrough();

/**
 * Teto de saída quando nem a organização (`settings.llm.params.maxOutputTokens`)
 * nem a chamada dizem um. Sem teto o pedido sai sem `max_tokens`, e o OpenRouter
 * reserva o MÁXIMO do modelo (64000 no Haiku 4.5) contra o saldo da chave: uma
 * chave com crédito para milhares de respostas curtas recusava todas com
 * "You requested up to 64000 tokens, but can only afford 7978" — medido em
 * produção. Uma resposta de WhatsApp com ferramentas cabe com folga em 4096.
 */
export const TETO_DE_SAIDA_PADRAO = 4096;

export function tetoDeSaida(daOrganizacao: number | undefined, daChamada: number | undefined): number {
  const base = daOrganizacao ?? TETO_DE_SAIDA_PADRAO;
  return daChamada === undefined ? base : Math.min(base, daChamada);
}

export interface RunModelCallInput {
  tenantId: string;
  leadId?: string | null;
  jobId?: string | null;
  /** Assistente Otis: a mensagem respondida. Uma cobrança por pergunta, mesmo reentregue. */
  perguntaId?: string | null;
  variantId?: string | null;
  /**
   * De QUEM é esta execução — `ai_agents.id` do agente publicado que está no
   * turno. Vai para `llm_calls.agent_id`, a coluna que existia com FK e nunca
   * era escrita (medido em produção: 0 de 130 linhas de `agent_turn`).
   *
   * Sem ela a aba "Execuções" da tela do agente não tem como filtrar o que
   * mostrar — e era por isso que ela dizia "Nenhuma execução ainda" enquanto o
   * agente respondia. Opcional porque a maioria dos chamadores é auxiliar
   * (classificador, compaction, flywheel) e não pertence a um agente.
   */
  agentId?: string | null;
  /** atribuição de custo: 'agent_turn' (default) | 'classifier' | 'compaction' | 'connection_test' */
  purpose?: string;
  system?: string;
  messages: ModelMessage[];
  tools?: ToolSet;
  /**
   * Teto do loop de tool-calls do generateText (vira stopWhen: stepCountIs). Sem
   * ele o SDK para no 1º step (default stepCountIs(1)) — tools executam mas o
   * modelo não vê o resultado. Quem chama passa o knob (ex.: AGENT_MAX_STEPS do
   * agente), nunca constante.
   */
  maxSteps?: number;
  /**
   * Encerra o loop quando o predicado for verdadeiro ao fim de uma etapa (além
   * do teto de `maxSteps`). É predicado, e não nome de tool, de propósito: o
   * rascunho assistido para quando há resposta ACEITA, não quando o modelo
   * chamou `send_message` — um envio vetado devolve o erro ao modelo para ele
   * reescrever na etapa seguinte, e parar ali entregava rascunho vazio.
   */
  pararQuando?: () => boolean;
  /**
   * A chamada deu certo no provedor, mas entregou algo a quem pediu? `false`
   * grava a linha (o custo é medido) com zero coins.
   */
  entregou?: (texto: string) => boolean;
  /** Teto por chamada auxiliar; nunca aumenta o limite configurado pela organização. */
  maxOutputTokens?: number;
  /** Cancelamento propagado pelo chamador; a falha continua registrada em llm_calls. */
  abortSignal?: AbortSignal;
}

export interface RunModelCallDeps {
  registry?: ProviderRegistry;
  log?: Logger;
}

/**
 * Texto do aviso de limiar. É PONTEIRO, não retrato: manda ver os números na
 * tela em vez de congelar um "80%" que envelhece no mesmo minuto em que o gasto
 * sobe. O statement do gate insere este item de dentro do banco, junto com a
 * leitura, e por isso os números do momento ainda não existem em JS quando o
 * texto é montado — a escolha do ponteiro transforma essa limitação em acerto.
 *
 * A cópia mora em `./orcamento` porque o caminho legado
 * (`workers/ai-response-worker.ts`) abre os MESMOS dois itens e não pode
 * importar este arquivo (ele arrastaria `pg` e o SDK para o bundle do Next).
 */

/** Só o que a linha de recusa em `llm_calls` grava — quem chama de fora do seam não tem mensagens. */
type RastroDaChamada = Pick<RunModelCallInput, 'tenantId' | 'leadId' | 'jobId' | 'perguntaId' | 'variantId' | 'agentId'>;

/** O que o statement do gate devolve — uma ida ao banco, um snapshot. */
interface LinhaDoOrcamento {
  teto: number | string | null;
  modo: string | null;
  efetivo_em: Date | null;
  limiar_pct: number | string | null;
  /** `numeric` do Postgres chega como STRING no node-pg. Sempre coagir. */
  gasto: string | number | null;
  avisado_antes: boolean | null;
}

/**
 * O GATE — lê o estado, deixa `decidirOrcamento` decidir, e executa o veredito.
 *
 * ═══ POR QUE ELE NÃO DECIDE NADA POR CONTA PRÓPRIA ═══
 *
 * A regra inteira mora em `./orcamento.ts`, pura e testável sem banco. Aqui só
 * há I/O: uma query, um insert quando bloqueia, um log. As duas condições
 * repetidas abaixo (`modo === 'off'` e `chave === 'off'`) NÃO são uma segunda
 * cópia da regra — são um atalho de CUSTO, e o que as autoriza é que a função
 * pura devolve `seguir` para as duas sob qualquer outro valor de entrada. Essa
 * concordância é cobrada por teste; se alguém mudar a função e não o atalho, o
 * teste vermelhece antes do cliente.
 *
 * ═══ O CUSTO NO CAMINHO QUENTE ═══
 *
 * Com `enforcement_mode = 'off'` — 100% das organizações no dia do upgrade,
 * porque a coluna nasce assim por DEFAULT — o gate volta ANTES de qualquer
 * query. É estritamente menos trabalho que o `assertBudget` de antes, que ia ao
 * banco somar `llm_calls` sempre que o jsonb tivesse um número.
 *
 * ═══ FALHA ABERTA NA AÇÃO, ABERTA NA INFORMAÇÃO ═══
 *
 * Erro na leitura do orçamento NUNCA bloqueia: o cliente não pode perder o
 * agente porque uma query falhou. Mas a causa vai para o log, nomeada — a frase
 * tranquilizadora sozinha é o que faz um defeito viver meses.
 *
 * Ordem (spec da cobrança §5): chave de emergência → teto do PLANO → orçamento da org.
 */
/** O que o gate recebe do seam. */
export interface EntradaDoGate {
  db: pg.Pool;
  organizationId: string;
  /** Só para o atalho de custo. A decisão usa o snapshot de `SQL_ORCAMENTO`. */
  orcamentoDaConfig: OrcamentoDaOrg;
  orcamentoIndisponivelPorque: string | null;
  chave: ChaveDeOrcamento;
  /** De QUEM é a chave carregada — o teto do plano só vincula a da instalação. */
  origemDaChave: OrigemDaChaveLlm;
  purpose: string;
  provider: string;
  model: string;
  origem: string;
  input: RastroDaChamada;
  log?: Logger;
}

/**
 * Exportado para o worker de mídia: a visão de imagem chama o provedor fora
 * deste seam (`workers/media-derive-worker.ts`) e precisa da MESMA recusa —
 * mesmo veredito, mesmo item na Central, mesma linha `orcamento_esgotado` em
 * `llm_calls`. Uma segunda cópia do gate seria uma segunda régua.
 */
export async function aplicarOrcamento(d: EntradaDoGate): Promise<void> {
  const comum = { organization_id: d.organizationId, purpose: d.purpose };
  const inicio = Date.now();

  // (1) A alavanca de emergência vem antes dos DOIS tetos. Decisão D-9 da
  // cobrança do revendedor: o interruptor único do dono da instalação desliga
  // também o teto do plano — é o bolso dele que os dois protegem.
  if (d.chave === 'off') {
    return;
  }

  // (2) O TETO DO PLANO, antes do orçamento da org: o `modo 'off'` dela não
  // desliga o que o dono da instalação vende. Só a chave da instalação consulta
  // (a chave própria é paga pela empresa). Consulta PRÓPRIA, e não pendurada em
  // `SQL_CONFIG_COM_ORCAMENTO`: o catch de lá troca para a query legada em
  // qualquer erro e desliga o orçamento de toda org — a função nova falhando
  // levaria junto o orçamento que já existe.
  // Com a cobrança desligada — a instalação de empresa única, quase todas —
  // o statement nem sai: a chave vem do memo de módulos (MEMO_DO_MODULO_MS).
  if (d.origemDaChave === 'chave_da_instalacao' && (await cobrancaLigadaComMemo(d.db))) {
    const plano = await lerTetoDoPlano(d.db, d.organizationId);
    if ('indisponivel' in plano) {
      d.log?.warn('llm: teto do plano não pôde ser lido — a chamada SEGUE sem ele', {
        ...comum,
        causa: plano.indisponivel,
      });
    } else if (
      decidirTetoDoPlano({
        tetoUsdCents: plano.tetoUsdCents,
        gastoUsdCents: plano.gastoUsdCents,
        origemDaChave: d.origemDaChave,
        purpose: d.purpose,
        chave: d.chave,
      }).acao === 'bloquear'
    ) {
      await recusarPorTeto(d, {
        refKind: 'plano',
        titulo: TITULO_TETO_DO_PLANO,
        corpo: CORPO_TETO_DO_PLANO,
        erro: new LlmBudgetExceededError(MOTIVO_TETO_DO_PLANO),
        gastoCents: plano.gastoUsdCents,
        tetoCents: plano.tetoUsdCents ?? 0,
        inicio,
      });
    }
  }

  // (3) O saldo de Otis Coins, com interruptor próprio.
  await aplicarSaldoDeCoins(d, inicio);

  // (4) O orçamento da ORGANIZAÇÃO — o de sempre.
  if (d.orcamentoIndisponivelPorque !== null) {
    d.log?.warn('llm: orçamento não pôde ser lido — a chamada SEGUE sem teto', {
      ...comum,
      causa: d.orcamentoIndisponivelPorque,
    });
    return;
  }
  if (d.orcamentoDaConfig.modo === 'off') {
    return;
  }

  let linha: LinhaDoOrcamento | undefined;
  try {
    const { rows } = await d.db.query<LinhaDoOrcamento>(SQL_ORCAMENTO, [
      d.organizationId,
      AVISO_TITULO,
      AVISO_CORPO,
    ]);
    linha = rows[0];
  } catch (err) {
    d.log?.warn('llm: consulta de orçamento falhou — a chamada SEGUE sem teto', {
      ...comum,
      ...normalizarErro(err),
    });
    return;
  }
  if (linha === undefined) {
    // `select` de CTEs escalares sempre devolve uma linha; zero linhas aqui é
    // um mundo que não deveria existir, e nele a resposta segue sendo a frouxa.
    d.log?.warn('llm: consulta de orçamento não devolveu linha — a chamada SEGUE', comum);
    return;
  }

  const gastoCents = Number(linha.gasto ?? 0);
  const tetoCents = Number(linha.teto ?? 0);
  const veredito = decidirOrcamento({
    modo: normalizarModoDeOrcamento(linha.modo),
    tetoCents,
    gastoCents,
    efetivoEm: linha.efetivo_em ?? null,
    agora: new Date(),
    purpose: d.purpose,
    chave: d.chave,
    limiarPct: Number(linha.limiar_pct ?? LIMIAR_PADRAO_PCT),
    avisadoNesteMes: linha.avisado_antes === true,
  });

  if (veredito.acao === 'seguir') {
    return;
  }
  if (veredito.acao === 'avisar_e_seguir') {
    // O item da Central já foi aberto pelo próprio statement (CTE `avisa`), no
    // mesmo snapshot que decidiu — aqui só sobra o log.
    d.log?.warn('llm: gasto de IA passou do aviso — a chamada SEGUE', {
      ...comum,
      porque: veredito.porque,
      gasto_cents: gastoCents,
      teto_cents: tetoCents,
    });
    return;
  }

  await recusarPorTeto(d, {
    refKind: 'ai_budget',
    titulo: BLOQUEIO_TITULO,
    corpo: corpoDoBloqueio(gastoCents, tetoCents),
    erro: new LlmBudgetExceededError(),
    gastoCents,
    tetoCents,
    inicio,
  });
}

/**
 * Lê o saldo e executa o veredito de `decidirSaldoDeCoins`. Falha de leitura segue.
 * Exportado para a transcrição pelo serviço, que cobra coins e fica fora do teto em dinheiro.
 */
export async function aplicarSaldoDeCoins(d: EntradaDoGate, inicio: number = Date.now()): Promise<void> {
  // O teto anti-loop vem antes do interruptor: vale em qualquer modo.
  let emLaco = false;
  try {
    emLaco = await barradaPeloAntiLoop(d.db, {
      organizationId: d.organizationId,
      contactId: d.input.leadId,
      purpose: d.purpose,
    });
  } catch (err) {
    d.log?.warn('llm: teto anti-loop não pôde ser conferido — a chamada SEGUE', {
      organization_id: d.organizationId,
      purpose: d.purpose,
      ...normalizarErro(err),
    });
  }
  if (emLaco) await recusarPorCoins(d, new OtisAntiLoopError(), inicio);

  // Lido direto do ambiente: há chamadores que montam a config só com as chaves de IA.
  const chave = chaveDeCoins(process.env.OTIS_COINS_ENFORCEMENT);
  if (chave === 'off' || !cobraCoins(d.purpose)) return;
  const comum = { organization_id: d.organizationId, purpose: d.purpose };

  let linha: { saldo: number; ja_cobrada: boolean } | undefined;
  try {
    const { rows } = await d.db.query<{ saldo: number; ja_cobrada: boolean }>(
      SQL_SALDO_DE_COINS,
      [d.organizationId, d.input.jobId ?? d.input.perguntaId ?? null, d.purpose],
    );
    linha = rows[0];
  } catch (err) {
    d.log?.warn('llm: saldo de Otis Coins não pôde ser lido — a chamada SEGUE', { ...comum, ...normalizarErro(err) });
    return;
  }

  const veredito = decidirSaldoDeCoins({
    chave,
    purpose: d.purpose,
    saldo: linha ? Number(linha.saldo) : null,
    jaCobrada: linha?.ja_cobrada === true,
  });
  if (veredito === 'seguir') return;
  if (veredito === 'avisar') {
    d.log?.warn('llm: saldo de Otis Coins não cobre a operação — a chamada SEGUE', { ...comum, saldo: linha?.saldo });
    return;
  }

  // Sobra menor que o preço nunca chega a zero pelo débito: marcar aqui dispara
  // o aviso de saldo acabado (trigger da 0729), uma vez por ciclo.
  await d.db
    .query('update otis_saldos set zerado_em = now() where organization_id = $1 and zerado_em is null', [d.organizationId])
    .catch(() => {});
  d.log?.warn('llm: chamada recusada por falta de Otis Coins', { ...comum, saldo: linha?.saldo });
  await recusarPorCoins(d, new OtisSaldoInsuficienteError(), inicio);
}

/** Linha de falha em `llm_calls` (a tela de Execuções mostra) e o `throw`. */
async function recusarPorCoins(d: EntradaDoGate, erro: OtisSaldoInsuficienteError, inicio: number): Promise<never> {
  await registrarFalha(d.db, {
    input: d.input,
    purpose: d.purpose,
    provider: d.provider,
    model: d.model,
    origem: d.origem,
    latencyMs: Date.now() - inicio,
    erro,
  }).catch(() => {
    // Gravar a recusa não pode impedir a recusa.
  });
  throw erro;
}

/**
 * Executa a recusa de UM dos dois tetos: item na Central, linha de erro em
 * `llm_calls`, log e o `throw`.
 *
 * `ref_kind`/`ref_id` existem para que ALGUÉM possa fechar o item: o insert de
 * antes não gravava ref nenhum, e nenhum auto-resolvedor o alcançava. E o dedup
 * olha o `ref_kind` (spec da cobrança §5): sem ele, o item aberto do plano
 * calaria o do orçamento da org, e vice-versa. `refKind` é uma união fechada,
 * por isso entra literal no SQL.
 */
async function recusarPorTeto(
  d: EntradaDoGate,
  r: {
    refKind: 'ai_budget' | 'plano';
    titulo: string;
    corpo: string;
    erro: LlmBudgetExceededError;
    gastoCents: number;
    tetoCents: number;
    inicio: number;
  },
): Promise<never> {
  await d.db.query(
    `insert into agent_inbox_items (organization_id, kind, severity, title, body, ref_kind, ref_id)
     select $1, 'budget_exceeded', 'critical', $2, $3, '${r.refKind}', $1
     where not exists (
       select 1 from agent_inbox_items
       where organization_id = $1 and kind = 'budget_exceeded' and status = 'open'
         and ref_kind = '${r.refKind}'
     )
     -- on conflict SEM ALVO pela mesma razão do statement do orçamento
     -- (SQL_ORCAMENTO): a forma com alvo exige que o índice já exista, e um
     -- clone fora de ordem falharia aqui com 42P10 — trocando a RECUSA (o erro
     -- lançado abaixo) por um erro de banco. Sem alvo, se outro processo abriu o
     -- mesmo item entre a guarda e o insert, a linha não entra e a recusa
     -- continua valendo. Cada família tem o seu índice (0540 para o orçamento
     -- da org; o da cobrança para o plano), então um não cala o outro.
     on conflict do nothing`,
    [d.organizationId, r.titulo, r.corpo],
  );
  // A recusa vira LINHA em llm_calls: a tela /app/ai/runs nasceu porque
  // "llm_calls só registrava sucesso", e o único caso em que o agente para DE
  // PROPÓSITO continuava invisível.
  await registrarFalha(d.db, {
    input: d.input,
    purpose: d.purpose,
    provider: d.provider,
    model: d.model,
    origem: d.origem,
    latencyMs: Date.now() - r.inicio,
    erro: r.erro,
  }).catch(() => {
    // Gravar a recusa não pode impedir a recusa.
  });
  d.log?.warn(
    r.refKind === 'plano' ? 'llm: chamada recusada pelo teto de IA do plano' : 'llm: chamada recusada por orçamento',
    {
      organization_id: d.organizationId,
      purpose: d.purpose,
      provider: d.provider,
      model: d.model,
      gasto_cents: r.gastoCents,
      teto_cents: r.tetoCents,
    },
  );
  throw r.erro;
}

/**
 * A CAUDA DO LAÇO DE TOOLS TAMBÉM VAI PARA O CACHE (só Anthropic, só laço).
 *
 * O prefixo estável (tools + system) já tem breakpoints de 1 h. Mas numa resposta
 * com laço de tools cada passo reenvia a abertura (checkpoint, contexto do lead,
 * histórico, mensagem) e os resultados dos passos anteriores — e isso ficava
 * DEPOIS do último breakpoint, cobrado a preço cheio em todo passo. Medido numa
 * instalação real (27/09/2026): ~3,5 passos por resposta, ~12 mil tokens sem
 * cache por passo, 46% do custo da resposta.
 *
 * `cache_control` no nível do pedido põe um breakpoint automático no fim da
 * conversa: o passo 2 em diante lê do cache o que o passo anterior já mandou. TTL
 * de 5 min: os passos de uma resposta são segundos, e 5 min custa menos para
 * escrever que 1 h. É o 3º de 4 breakpoints, e o de 1 h vem antes do de 5 min,
 * como a API exige. Fora do laço (um passo só) não entra: escrever sem reler
 * só encarece.
 */
export function cacheDaCauda(
  provider: string,
  maxSteps: number | undefined,
): { providerOptions?: { anthropic: { cacheControl: { type: 'ephemeral'; ttl: '5m' } } } } {
  if (provider !== 'anthropic' || maxSteps === undefined || maxSteps <= 1) return {};
  return { providerOptions: { anthropic: { cacheControl: { type: 'ephemeral', ttl: '5m' } } } };
}

export async function runModelCall(db: pg.Pool, cfg: LlmEdgeConfig, input: RunModelCallInput, deps: RunModelCallDeps = {}) {
  // O knob do raciocínio da DeepSeek entra pela fábrica: `deepseekThinking` só é
  // lido pela fábrica `deepseek`, então os outros provedores não têm como mudar.
  const registry = deps.registry ?? createDefaultRegistry({ deepseekThinking: cfg.deepseekThinking });
  const purpose = input.purpose ?? 'agent_turn';

  const config = await resolveOrgLlmConfig(db, cfg, input.tenantId);
  const model = config.defaultModel;
  // `llm_calls.origem_da_escolha`: só há uma desde o motor central.
  const origem = 'plataforma';
  const factory = registry[config.provider];
  if (factory === undefined) {
    throw new LlmProviderUnknownError();
  }
  const parsedParams = paramsSchema.safeParse(config.params);
  if (!parsedParams.success) {
    throw new Error('params inválidos em organizations.settings.llm.params — corrija a config da org');
  }
  const { temperature, topP, topK, maxOutputTokens } = parsedParams.data;

  // ═══ O TETO, LOGO ANTES DE SAIR BYTE ═══
  //
  // Fica DEPOIS da resolução de modelo/provider, e não antes como o
  // `assertBudget` de origem, por uma razão de informação: a recusa agora vira
  // linha em `llm_calls`, e aquela tabela tem `model text not null`. Chamado no
  // ponto antigo, o gate teria de inventar um nome de modelo para gravar — e um
  // valor inventado numa tabela de auditoria é pior que a linha faltando.
  // Continua ANTES de qualquer byte ao provedor, que é a propriedade que
  // importa: bloqueio custa zero token.
  await aplicarOrcamento({
    db,
    organizationId: input.tenantId,
    orcamentoDaConfig: config.orcamento,
    orcamentoIndisponivelPorque: config.orcamentoIndisponivelPorque,
    // A chave EFETIVA da instalação: a linha escrita na tela de admin vence, e
    // o valor do `.env` (que veio na config) é o PISO. A leitura é feita AQUI,
    // a cada chamada, porque é aqui que a decisão acontece — um snapshot no
    // boot faria o kill switch da tela só valer depois de reiniciar o worker
    // (issue #1034). Sem banco lido nesta vida do processo, isto é o de hoje.
    chave: chaveDeOrcamentoDaInstalacao(cfg.budgetEnforcement ?? 'on'),
    origemDaChave: config.origemDaChave,
    purpose,
    provider: config.provider,
    model,
    origem,
    input,
    ...(deps.log ? { log: deps.log } : {}),
  });

  // Disciplina de cache: o prefixo estável org-wide (system do playbook + tools
  // em ordem determinística) ganha os breakpoints AQUI, no seam — call sites
  // passam system/tools crus. Tudo por-lead vive em input.messages, DEPOIS do
  // breakpoint. TTL: knob LLM_CACHE_TTL; '1h' é a doutrina.
  const prefix = buildStablePrefix({
    system: input.system,
    tools: input.tools,
    cacheTtl: cfg.cacheTtl ?? '1h',
  });

  const startedAt = Date.now();
  let result: Awaited<ReturnType<typeof generateText>>;
  try {
    input.abortSignal?.throwIfAborted();
    // `system` aceita SystemModelMessage (com providerOptions de cache) — igual
    // em v6 e v7 (smoke prova que o cacheControl continua virando cache_control).
    result = await generateText({
      model: factory(config.apiKey, model),
      system: prefix.system,
      messages: input.messages,
      abortSignal: input.abortSignal,
      tools: guardServiceTools(prefix.tools),
      stopWhen:
        input.maxSteps === undefined
          ? undefined
          : input.pararQuando === undefined
            ? stepCountIs(input.maxSteps)
            : [stepCountIs(input.maxSteps), input.pararQuando],
      ...cacheDaCauda(config.provider, input.maxSteps),
      temperature,
      topP,
      topK,
      maxOutputTokens: tetoDeSaida(maxOutputTokens, input.maxOutputTokens),
    });
  } catch (err) {
    err = identificarConteudoBloqueado(err) ?? err;
    // Provedor recusou a chave, modelo não existe, conta sem saldo? A falha
    // vira linha em llm_calls ANTES de subir — a tabela que deveria explicar
    // não pode ficar vazia justo no caso que precisa de explicação.
    await registrarFalha(db, {
      input,
      purpose,
      provider: config.provider,
      model,
      origem,
      latencyMs: Date.now() - startedAt,
      erro: err,
    }).catch(() => {
      // O log da falha não pode causar uma segunda falha.
    });
    deps.log?.error('llm: chamada falhou', {
      organization_id: input.tenantId,
      purpose,
      provider: config.provider,
      model,
      origem_da_escolha: origem,
      ...normalizarErro(err),
    });
    throw err;
  }
  const latencyMs = Date.now() - startedAt;

  const usage = {
    inputTokens: result.usage.inputTokens ?? 0,
    outputTokens: result.usage.outputTokens ?? 0,
    cacheReadTokens: result.usage.inputTokenDetails.cacheReadTokens ?? 0,
    cacheWriteTokens: result.usage.inputTokenDetails.cacheWriteTokens ?? 0,
  };
  // O TTL é o MESMO que gravou o prefixo estável acima: a gravação de cache custa
  // 1.25× a entrada em 5m e 2× em 1h, e supor a doutrina superfaturaria 60% da
  // parcela de cache write em quem usa o knob.
  const cost = costCents(model, usage, cfg.cacheTtl ?? '1h');

  const { rows } = await db.query<{ id: string }>(
    `insert into llm_calls
       (organization_id, contact_id, job_id, variant_id, purpose, provider, model,
        input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost_cents, latency_ms,
        status, origem_da_escolha, agent_id, coins, otis_pergunta_id)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'ok', $14, $15, $16, $17)
     returning id`,
    [
      input.tenantId,
      input.leadId ?? null,
      input.jobId ?? null,
      input.variantId ?? null,
      purpose,
      config.provider,
      model,
      usage.inputTokens,
      usage.outputTokens,
      usage.cacheReadTokens,
      usage.cacheWriteTokens,
      cost,
      latencyMs,
      origem,
      input.agentId ?? null,
      coinsDaChamada(purpose, input.entregou?.(result.text ?? '') === false),
      input.perguntaId ?? null,
    ],
  );

  // Só métricas — nunca conteúdo de mensagem (PII) nem chave.
  deps.log?.info('llm: chamada concluída', {
    organization_id: input.tenantId,
    provider: config.provider,
    model,
    purpose,
    origem_da_escolha: origem,
    ...usage,
    cost_cents: cost,
    latency_ms: latencyMs,
  });
  return {
    result,
    callId: rows[0]?.id ?? null,
    provider: config.provider,
    model,
    usage,
    costCents: cost,
    latencyMs,
    origem,
  };
}

/**
 * Classifica o erro do provedor num vocabulário nosso.
 *
 * Existe porque provedores diferentes relatam o MESMO problema de formas
 * diferentes: a mesma chave inválida vira `AI_APICallError` num, `401
 * Unauthorized` noutro e `authentication_error` num terceiro. Sem normalizar, a
 * tela de execuções mostraria três textos distintos e o operador não saberia
 * que os três são a mesma conversa — "a chave está errada".
 *
 * Os baldes são escolhidos pela AÇÃO que cada um exige de quem instalou:
 * trocar a chave, escolher outro modelo, esperar/pagar, ou aguardar o provedor.
 */
/**
 * Exportada para o diagnóstico da instalação usar a MESMA régua. Sem isto,
 * "por que o funcionário não responde" teria uma classificação própria, e as
 * duas telas dariam nomes diferentes ao mesmo erro do provedor.
 */
export function normalizarErro(err: unknown): {
  error_code: string;
  error_message: string;
  http_status: number | null;
} {
  const bloqueio = identificarConteudoBloqueado(err);
  if (bloqueio) return { error_code: 'conteudo_bloqueado', error_message: bloqueio.message, http_status: bloqueio.statusCode ?? null };
  const bruto = err instanceof Error ? err.message : String(err);
  const status =
    (err as { statusCode?: number; status?: number })?.statusCode ??
    (err as { statusCode?: number; status?: number })?.status ??
    null;

  // O único erro deste seam que NÃO vem do provedor: a recusa é NOSSA, e é
  // deliberada. Casada pela CLASSE e não por regex, porque aqui não há três
  // grafias de fornecedor para reconciliar — há um objeto que nós mesmos
  // construímos. Sem este ramo a tela de Execuções mostraria "Não conseguimos
  // classificar esta falha" no caso mais bem explicado do produto.
  if (err instanceof OtisAntiLoopError) {
    return { error_code: 'limite_anti_loop', error_message: redigirMensagemDoProvedor(bruto), http_status: null };
  }
  if (err instanceof OtisSaldoInsuficienteError) {
    return { error_code: 'otis_coins_esgotados', error_message: redigirMensagemDoProvedor(bruto), http_status: null };
  }
  if (err instanceof LlmBudgetExceededError) {
    return { error_code: 'orcamento_esgotado', error_message: redigirMensagemDoProvedor(bruto), http_status: null };
  }
  let codigo = 'erro_desconhecido';
  if (status === 401 || status === 403 || /unauthor|invalid.*api.?key|authentication|incorrect api key/i.test(bruto)) {
    codigo = 'credencial_recusada';
  } else if (status === 404 || /model.*not.*found|does not exist/i.test(bruto)) {
    codigo = 'modelo_inexistente';
  } else if (status === 429 || /rate.?limit|quota|insufficient.*credit|credit balance is too low|no credits remaining/i.test(bruto)) {
    // A Anthropic diz "sem crédito" com 400 ("Your credit balance is too low…"),
    // o mesmo status de um pedido malformado — só a frase distingue. Sem ela a
    // tela de Execuções mostrava "erro desconhecido" no caso mais fácil de
    // resolver (recarregar). A espera pela recarga é da fila: `espera-de-saldo.ts`.
    codigo = 'limite_ou_saldo';
  } else if ((status !== null && status >= 500) || /timeout|ECONNREFUSED|fetch failed|network/i.test(bruto)) {
    codigo = 'provedor_indisponivel';
  } else if (/tool|function.?call/i.test(bruto)) {
    codigo = 'modelo_sem_ferramentas';
  }

  return {
    error_code: codigo,
    // Redigida E truncada. O comentário anterior dizia "sem
    // prompt/resposta/chave" e o único tratamento era o `slice` — a garantia
    // estava escrita e não existia, que é pior que não existir e ninguém
    // achar que existe.
    //
    // A mensagem crua do provedor vai para `llm_calls.error_message`, sai no
    // JSON de `GET /api/v1/ai/runs` e é renderizada na tela de Execuções para
    // qualquer `manager` da organização. Um endpoint OpenAI-compatível
    // apontado por `base_url` — caminho que o painel de provedores abre — pode
    // ecoar no corpo de erro o header de autorização ou o prompt recebido.
    error_message: redigirMensagemDoProvedor(bruto),
    http_status: typeof status === 'number' ? status : null,
  };
}

/**
 * Tira da mensagem do provedor o que não pode aparecer numa tela: segredo e
 * dado do titular. Trunca DEPOIS de redigir — cortar antes deixaria meia chave
 * passar, e meia chave ainda identifica de quem ela é.
 *
 * Os padrões de chave (`sk-…`, `Bearer …`) vêm daqui e não do
 * `lib/sentry/scrub.ts` porque lá o alvo é PII de titular; os dois se somam.
 */
export function redigirMensagemDoProvedor(bruto: string): string {
  const semSegredo = bruto
    // Chaves de API dos provedores que este produto fala: `sk-ant-…`,
    // `sk-or-v1-…`, `sk-proj-…`, `sk-…`, e as do Google (`AIza…`).
    .replace(/\bsk-[A-Za-z0-9_-]{8,}/g, '[CHAVE]')
    .replace(/\bAIza[A-Za-z0-9_-]{10,}/g, '[CHAVE]')
    // A chave no formato `apikey_<hex>_<hex>`, que não tem `sk-` e aparece solta.
    .replace(/\bapikey_[A-Za-z0-9_]{16,}/g, '[CHAVE]')
    // O header inteiro, em qualquer caixa, com ou sem `Authorization:` na
    // frente — é assim que ele costuma aparecer ecoado num corpo de erro.
    .replace(/\b[Bb]earer\s+[A-Za-z0-9._-]{8,}/g, 'Bearer [CHAVE]')
    .replace(/\b(x-api-key|api[-_]?key|authorization)\b\s*[:=]\s*\S+/gi, '$1: [CHAVE]');
  return scrubMessage(semSegredo).slice(0, 500);
}

/**
 * Grava a chamada que FALHOU, na MESMA tabela do sucesso.
 *
 * Mesma tabela de propósito: a tela de execuções conta a história de um ponto em
 * ordem, e separar erros noutra tabela faria a leitura precisar de dois lugares
 * — que é exatamente como um dos dois para de ser olhado.
 *
 * Tokens ficam em zero e o custo em NULL: a chamada não consumiu nada, e `null`
 * é "não sei", nunca "de graça" — mesma doutrina da coluna `cost_cents`.
 */
async function registrarFalha(
  db: pg.Pool,
  d: {
    input: RastroDaChamada;
    purpose: string;
    provider: string;
    model: string;
    origem: string;
    latencyMs: number;
    erro: unknown;
  },
): Promise<void> {
  const { error_code, error_message, http_status } = normalizarErro(d.erro);
  await db.query(
    `insert into llm_calls
       (organization_id, contact_id, job_id, variant_id, purpose, provider, model,
        input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost_cents, latency_ms,
        status, error_code, error_message, http_status, origem_da_escolha, agent_id)
     values ($1, $2, $3, $4, $5, $6, $7, 0, 0, 0, 0, null, $8, 'erro', $9, $10, $11, $12, $13)`,
    [
      d.input.tenantId,
      d.input.leadId ?? null,
      d.input.jobId ?? null,
      d.input.variantId ?? null,
      d.purpose,
      d.provider,
      d.model,
      d.latencyMs,
      error_code,
      error_message,
      http_status,
      d.origem,
      d.input.agentId ?? null,
    ],
  );
}
