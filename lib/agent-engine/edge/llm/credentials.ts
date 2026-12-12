/**
 * Config de uma chamada de LLM: o motor e a chave são da PLATAFORMA
 * (`lib/ai/modelo-da-plataforma.ts`); da organização vêm só os params de
 * `organizations.settings->'llm'` e o teto de `ai_budgets`.
 *
 * O TETO não mora no jsonb: desde a migration 0159 ele é `ai_budgets` (teto,
 * modo, carência, limiar), lido aqui no mesmo round-trip via `left join`.
 *
 * A config é lida A CADA chamada — trocar teto é UPDATE, sem restart.
 */
import type pg from 'pg';

import { IA_NAO_CONFIGURADA, motorDaPlataforma, VARIAVEL_DA_CHAVE } from '@/lib/ai/modelo-da-plataforma';
import { logger } from '@/lib/logger';
import { z } from 'zod';

import {
  LIMIAR_PADRAO_PCT,
  normalizarChaveDeOrcamento,
  normalizarModoDeOrcamento,
  type ChaveDeOrcamento,
  type ModoDeOrcamento,
} from './orcamento';
import type { RaciocinioDeepseek } from './providers';
import type { CacheTtl } from './stable-prefix';

/** Config da camada LLM montada do env validado (padrão crmEdgeConfigFromEnv). */
export interface LlmEdgeConfig {
  /** chaves de plataforma; opcionais no boot. */
  anthropicApiKey?: string;
  /**
   * Mesma ideia para OpenAI. Existia só a da Anthropic, e isso quebrava a
   * transcrição de áudio: o Whisper é da OpenAI, mas a org que usa Anthropic
   * como provedor de chat não tem credencial OpenAI cadastrada — e o
   * instalador coleta OPENAI_API_KEY justamente para isso. Sem este fallback
   * a chave do instalador não chegava a lugar nenhum.
   */
  openaiApiKey?: string;
  /**
   * Mesma ideia para a OpenRouter — e o buraco era pior, porque o instalador
   * passou a OFERECER OpenRouter como primeira opção. Quem escolhia e não
   * cadastrava chave da Anthropic tinha `LlmNotConfiguredError` em tudo que
   * passa por este seam, com a mensagem de erro mandando cadastrar justamente
   * as duas chaves que ele decidiu não usar. Na derivação de mídia o desfecho
   * era mudo: 5 tentativas, `media_derived_status='failed'`, zero avisos.
   */
  openrouterApiKey?: string;
  /**
   * TTL do prefixo estável de cache (knob LLM_CACHE_TTL). Opcional para quem
   * monta a config na mão (testes) — o seam aplica a doutrina '1h' quando ausente.
   */
  cacheTtl?: CacheTtl;
  /**
   * Toggle do raciocínio (thinking) da DeepSeek — knob DEEPSEEK_THINKING.
   * Ausente = `'provider'`: o provedor decide (raciocínio LIGADO). Só a
   * DeepSeek lê este valor; os outros provedores não passam por essa fábrica.
   */
  deepseekThinking?: RaciocinioDeepseek;
  /**
   * `AI_BUDGET_ENFORCEMENT` já normalizado — o kill switch do operador da
   * instalação. Ausente = `'on'`, e `'on'` NÃO LIGA NADA: significa apenas
   * "respeite o que cada organização escolheu". A chave só sabe AFROUXAR.
   *
   * Vive aqui, e não lida de `process.env` dentro do seam, porque a camada tem
   * um dono de env por processo: o app (`lib/env.ts`) e o worker
   * (`lib/agent-engine/env.ts`) montam esta config, e `loadEnv` do worker
   * REMOVE o que o schema dele não declara. Uma leitura direta de
   * `process.env` aqui pareceria funcionar no app e sumiria no worker — que é
   * exatamente onde a IA gasta.
   */
  budgetEnforcement?: ChaveDeOrcamento;
}

/**
 * ⚠️ `OPENAI_API_KEY` entra aqui, e não entrava antes — o campo `openaiApiKey`
 * existia no tipo e era lido em `resolveOrgLlmConfig`, mas NENHUM caminho do
 * agente o preenchia (só o worker de transcrição de áudio montava a config na
 * mão). O efeito: numa instalação com a chave da OpenAI no `.env`, um agente com
 * modelo OpenAI caía em `LlmNotConfiguredError` — a chave estava lá, coletada
 * pelo instalador, e o turno morria como se não estivesse. Um campo declarado que
 * ninguém preenche é pior que um campo ausente: faz quem lê o código concluir que
 * o caminho existe.
 */
export function llmEdgeConfigFromEnv(env: {
  ANTHROPIC_API_KEY?: string;
  OPENAI_API_KEY?: string;
  OPENROUTER_API_KEY?: string;
  LLM_CACHE_TTL?: string;
  AI_BUDGET_ENFORCEMENT?: string;
  DEEPSEEK_THINKING?: string;
}): LlmEdgeConfig {
  const ttl = env.LLM_CACHE_TTL ?? '1h';
  if (ttl !== '5m' && ttl !== '1h') {
    throw new Error("LLM_CACHE_TTL inválido — use '5m' ou '1h' (default 1h)");
  }
  const raciocinio = env.DEEPSEEK_THINKING ?? 'provider';
  if (raciocinio !== 'provider' && raciocinio !== 'disabled') {
    throw new Error("DEEPSEEK_THINKING inválido — use 'provider' ou 'disabled' (default provider)");
  }
  return {
    ...(env.ANTHROPIC_API_KEY ? { anthropicApiKey: env.ANTHROPIC_API_KEY } : {}),
    ...(env.OPENAI_API_KEY ? { openaiApiKey: env.OPENAI_API_KEY } : {}),
    ...(env.OPENROUTER_API_KEY ? { openrouterApiKey: env.OPENROUTER_API_KEY } : {}),
    cacheTtl: ttl,
    deepseekThinking: raciocinio,
    // Sem `if` de valor vazio, ao contrário das chaves acima: aqui o ausente
    // TEM um significado ('on'), e o normalizador é quem o dá. Um campo
    // opcional que some faria o seam ter de repetir o default, e dois defaults
    // é como um dos dois fica para trás.
    budgetEnforcement: normalizarChaveDeOrcamento(env.AI_BUDGET_ENFORCEMENT),
  };
}

/** A instalação está sem a chave de IA. A mensagem vai para a tela; a variável, para o log. */
export class LlmNotConfiguredError extends Error {
  override readonly name = 'llm_not_configured';
  constructor() {
    super(IA_NAO_CONFIGURADA);
  }
}

/**
 * O teto da organização, como o resolvedor o leu. É o ESTADO, nunca a decisão:
 * quem decide é `decidirOrcamento` (`./orcamento.ts`), e quem lhe entrega os
 * números é o statement do gate — não este objeto.
 *
 * ⚠️ ESTES VALORES SERVEM SÓ AO ATALHO DE CUSTO. O gate os usa para uma única
 * pergunta ("vale a pena ir ao banco?") e depois relê tudo dentro de
 * `SQL_ORCAMENTO`, que enxerga um snapshot atômico junto com os inserts.
 * Decidir sobre a cópia daqui seria decidir sobre um número mais velho que o
 * aviso que ele mesmo abriria.
 */
export interface OrcamentoDaOrg {
  modo: ModoDeOrcamento;
  /** `ai_budgets.monthly_limit_cents` — centavo de DÓLAR (ver `pricing.ts`). */
  tetoCents: number;
  efetivoEm: Date | null;
  limiarPct: number;
}

/**
 * De QUEM é a chave. Só existe uma origem desde o fim das chaves próprias; o tipo
 * fica porque o teto do plano pergunta por ele.
 */
export type OrigemDaChaveLlm = 'chave_da_instalacao';

export interface OrgLlmConfig {
  provider: string;
  /** a chave da plataforma — existe só em memória, jamais logada/persistida */
  apiKey: string;
  origemDaChave: OrigemDaChaveLlm;
  /** o modelo da plataforma */
  defaultModel: string;
  params: Record<string, unknown>;
  orcamento: OrcamentoDaOrg;
  /**
   * `null` = a leitura do orçamento foi normal. Não-nulo = a causa, já pronta
   * para log, de o resolvedor ter caído na query legada.
   *
   * UM campo e não um par `boolean` + `string`: dois campos que só fazem
   * sentido juntos são dois campos que podem discordar. Não-nulo já significa
   * "indisponível", e ainda carrega o PORQUÊ — que é o que separa falhar
   * ABERTO na informação de falhar em silêncio.
   */
  orcamentoIndisponivelPorque: string | null;
}

// Leitura DEFENSIVA de organizations.settings->'llm' (jsonb livre): campo com
// shape errado cai no default, nunca derruba o turno.
//
// `monthly_budget_cents` SAIU daqui (migration 0159): o teto deixou de morar
// num escalar de jsonb livre lido por dois `.catch()` — onde valor com forma
// errada virava `null` e `null` era ilimitado, isto é, o campo que protegia
// falhava ABERTO por construção — e passou a morar em `ai_budgets`, com CHECK,
// tela, RLS e auditoria. Os demais `.catch()` ficam: são a defesa certa para o
// que continua sendo jsonb livre.
const llmSettingsSchema = z
  .object({ params: z.record(z.string(), z.unknown()).catch({}) })
  .passthrough()
  .catch({ params: {} });

/**
 * A leitura em UMA ida ao banco: os knobs de jsonb e o teto, `left join` na PK
 * de uma tabela de uma linha por organização — o mesmo round-trip que a query
 * anterior fazia sozinha.
 *
 * `left join` e nunca `join`: NENHUM gatilho de `organizations` semeia
 * `ai_budgets` (os produtores são o gatilho de `llm_calls`, os dois backfills
 * do baseline e o PATCH da tela). Um `join` faria organização sem linha
 * desaparecer da consulta e o resolvedor concluir "organização inexistente" —
 * derrubando toda chamada de IA dela.
 */
const SQL_CONFIG_COM_ORCAMENTO = `
  select o.settings->'llm'            as llm,
         b.monthly_limit_cents        as teto,
         b.enforcement_mode           as modo,
         b.enforcement_effective_at   as efetivo_em,
         b.alarm_threshold_pct        as limiar_pct
    from organizations o
    left join ai_budgets b on b.organization_id = o.id
   where o.id = $1`;

/** A query de antes da 0159 — a rede quando o schema do clone está atrasado. */
const SQL_CONFIG_LEGADO = `select settings->'llm' as llm from organizations where id = $1`;

interface LinhaDeConfig {
  llm: unknown;
  teto?: number | string | null;
  modo?: string | null;
  efetivo_em?: Date | null;
  limiar_pct?: number | string | null;
}

const ORCAMENTO_DESLIGADO: OrcamentoDaOrg = {
  modo: 'off',
  tetoCents: 0,
  efetivoEm: null,
  limiarPct: LIMIAR_PADRAO_PCT,
};

/**
 * O erro do Postgres em uma linha, para log. Leva o SQLSTATE porque é ele que
 * separa "o clone não aplicou o apêndice" (`42703`) de "o banco caiu" — e a
 * frase tranquilizadora ("orçamento indisponível") sem a causa manda a próxima
 * pessoa investigar do zero.
 */
function causaDoBanco(err: unknown): string {
  const codigo = (err as { code?: unknown } | null)?.code;
  const texto = err instanceof Error ? err.message : String(err);
  return `${typeof codigo === 'string' ? codigo : 'sem_sqlstate'}: ${texto}`.slice(0, 300);
}

/**
 * O motor e a chave da plataforma, mais os params e o teto desta organização.
 * Sem a chave no ambiente → `LlmNotConfiguredError`.
 */
export async function resolveOrgLlmConfig(
  db: pg.Pool,
  cfg: LlmEdgeConfig,
  organizationId: string,
): Promise<OrgLlmConfig> {
  // ⚠️ O RESOLVEDOR NUNCA LANÇA POR SCHEMA DESATUALIZADO.
  //
  // `hostgator-setup-kit/update.sh` aplica o baseline com `|| true` e SEM
  // `ON_ERROR_STOP`, e só depois sobe a imagem nova. Um apêndice parcialmente
  // aplicado deixa a imagem nova consultando uma coluna que não existe — e um
  // throw aqui derrubaria TODA chamada de LLM de TODA organização daquele
  // clone, que é pior do que o estrangulamento que este trabalho existe para
  // evitar. É a mesma lei que o CLAUDE.md já escreve para a marca
  // ("Resolvedor NUNCA lança"), aplicada onde ela também vale.
  //
  // Uma query no caminho feliz; duas só no caminho quebrado. E a queda é
  // ABERTA NA AÇÃO (modo 'off' ⇒ ninguém é bloqueado por um erro de leitura) e
  // ABERTA NA INFORMAÇÃO (`orcamentoIndisponivelPorque` carrega a causa até o
  // log do seam) — nunca a frase tranquilizadora sozinha.
  let rows: LinhaDeConfig[];
  let orcamentoIndisponivelPorque: string | null = null;
  try {
    ({ rows } = await db.query<LinhaDeConfig>(SQL_CONFIG_COM_ORCAMENTO, [organizationId]));
  } catch (err) {
    orcamentoIndisponivelPorque = causaDoBanco(err);
    ({ rows } = await db.query<LinhaDeConfig>(SQL_CONFIG_LEGADO, [organizationId]));
  }
  if (rows.length === 0) {
    throw new Error('organização inexistente ao resolver config LLM');
  }
  const linha = rows[0];
  const settings = llmSettingsSchema.parse(linha?.llm ?? {});

  // Organização sem linha em `ai_budgets` cai aqui com tudo nulo, e o
  // normalizador resolve `modo` para 'off'. NULO É SEMPRE A RESPOSTA MAIS
  // FROUXA — em toda coluna, em todo caminho deste arquivo.
  const orcamento: OrcamentoDaOrg =
    orcamentoIndisponivelPorque !== null
      ? ORCAMENTO_DESLIGADO
      : {
          modo: normalizarModoDeOrcamento(linha?.modo),
          tetoCents: Number(linha?.teto ?? 0),
          efetivoEm: linha?.efetivo_em ?? null,
          limiarPct: Number(linha?.limiar_pct ?? LIMIAR_PADRAO_PCT),
        };

  const { provider, model } = motorDaPlataforma();
  const apiKey = {
    openai: cfg.openaiApiKey,
    anthropic: cfg.anthropicApiKey,
    openrouter: cfg.openrouterApiKey,
  }[provider];
  if (!apiKey) {
    logger.error('llm: falta a chave de IA da plataforma no ambiente do servidor', {
      organization_id: organizationId,
      variavel: VARIAVEL_DA_CHAVE[provider],
    });
    throw new LlmNotConfiguredError();
  }

  return {
    provider,
    apiKey,
    origemDaChave: 'chave_da_instalacao',
    defaultModel: model,
    params: settings.params,
    orcamento,
    orcamentoIndisponivelPorque,
  };
}
