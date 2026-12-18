import { expect, it, vi } from 'vitest';
import type pg from 'pg';

import {
  decidirRajada,
  janelaDeRajada,
  debounceEfetivo,
  tetoDaRajada,
  TETO_DEBOUNCE_MS,
  TETO_RAJADA_MS,
} from './debounce';

const alvo = { organizationId: 'org1', contactId: 'contato1' };
/** Instante fixo: a janela é aritmética e o teste não depende do relógio. */
const AGORA = 1_700_000_000_000;

/** Pool falso no padrão do `drain.test.ts`: responde por leitura do SQL. */
function poolFalso(
  resposta: (sql: string) => { id: string }[],
  chamadas: string[] = [],
  parametros: unknown[][] = [],
): pg.Pool {
  const query = vi.fn().mockImplementation((sql: string, params: unknown[] = []) => {
    chamadas.push(sql);
    parametros.push(params);
    return { rows: resposta(sql) };
  });
  return { query } as unknown as pg.Pool;
}

it('mensagem dentro da janela viaja de carona no job pendente — sem abrir turno novo', async () => {
  const chamadas: string[] = [];
  const pool = poolFalso(() => [{ id: 'job-pendente' }], chamadas);

  const decisao = await decidirRajada(pool, alvo, 500, AGORA);

  expect(decisao).toEqual({ tipo: 'coalescido', jobId: 'job-pendente' });
  expect(chamadas).toHaveLength(1);
  expect(chamadas[0]).toContain("kind = 'inbound_turn'");
});

/**
 * A janela DESLIZA: a carona é um UPDATE que reinicia o `run_after` (agora +
 * debounce), limitado ao teto contado do `created_at` do job. Tirar o UPDATE, o
 * `least` do teto ou o `greatest` (a janela nunca anda para trás) deixa isto
 * vermelho.
 */
it('a carona reinicia a janela do job e respeita o teto desde a primeira mensagem', async () => {
  const chamadas: string[] = [];
  const parametros: unknown[][] = [];
  const pool = poolFalso(() => [{ id: 'job-pendente' }], chamadas, parametros);

  await decidirRajada(pool, alvo, 15_000, AGORA);

  expect(chamadas[0]).toMatch(/^update job_queue/);
  expect(chamadas[0]).toContain('greatest(run_after, least(');
  expect(chamadas[0]).toContain('created_at + ($4::bigint * interval');
  expect(chamadas[0]).toContain("status = 'pending' and run_after > now()");
  expect(parametros[0]).toEqual(['org1', 'contato1', 15_000, TETO_RAJADA_MS]);
});

it('o teto da rajada é 50s e nunca fica abaixo da janela configurada', () => {
  expect(TETO_RAJADA_MS).toBe(50_000);
  expect(tetoDaRajada(15_000)).toBe(50_000);
  expect(tetoDaRajada(60_000)).toBe(60_000);
});

it('job levado pelo worker entre o achar e o empurrar: nenhuma linha volta e a mensagem abre job novo', async () => {
  const pool = poolFalso(() => []);

  const decisao = await decidirRajada(pool, alvo, 15_000, AGORA);

  expect(decisao).toEqual({ tipo: 'enfileirar', runAfter: new Date(AGORA + 15_000) });
});

it('sem job futuro: a janela abre em agora + debounceMs', async () => {
  const pool = poolFalso(() => []);

  const decisao = await decidirRajada(pool, alvo, 500, AGORA);

  expect(decisao).toEqual({ tipo: 'enfileirar', runAfter: new Date(AGORA + 500) });
});

it('debounce 0 desliga a coalescência: job imediato e nenhuma consulta', async () => {
  const chamadas: string[] = [];
  const pool = poolFalso(() => [{ id: 'nao-deveria-ser-lido' }], chamadas);

  const decisao = await decidirRajada(pool, alvo, 0, AGORA);

  expect(decisao).toStrictEqual({ tipo: 'enfileirar', runAfter: undefined });
  expect(chamadas).toHaveLength(0);
});

/**
 * A lição do #830 fica presa na consulta: job em HOLD não recebe carona.
 *
 * `enforceHolds` (session-watchdog.ts) marca hold com `run_after = 'infinity'`,
 * que É maior que `now()` — então a consulta sem a exclusão devolve um job que
 * nunca vai rodar, e toda mensagem nova do contato coagula nele para sempre
 * (medido em produção: 6 mensagens em 7h, zero resposta).
 *
 * O pool falso abaixo faz o papel do banco: devolve o job em hold SE a consulta
 * não o excluir. Tirar o predicado do SQL deixa este teste vermelho.
 */
it('job em hold não recebe carona — a consulta precisa excluir held_run_after', async () => {
  const chamadas: string[] = [];
  const pool = poolFalso((sql) => (sql.includes('held_run_after') ? [] : [{ id: 'job-em-hold' }]), chamadas);

  const decisao = await decidirRajada(pool, alvo, 500, AGORA);

  expect(chamadas[0]).toContain('held_run_after');
  expect(decisao).toEqual({ tipo: 'enfileirar', runAfter: new Date(AGORA + 500) });
});

it('janelaDeRajada: sem debounce não há janela; com debounce a janela é agora + janela', () => {
  expect(janelaDeRajada(0, AGORA)).toBeUndefined();
  expect(janelaDeRajada(750, AGORA)?.getTime()).toBe(AGORA + 750);
});

// ── Leitor de debounce configurável por agente (issue #1856) ────────────
const ENV = 15_000;

it('debounceEfetivo: campo vazio (null) usa o default da instalação — regressão zero', () => {
  expect(debounceEfetivo(null, ENV)).toBe(ENV);
  expect(debounceEfetivo(undefined, ENV)).toBe(ENV);
});

it('debounceEfetivo: campo preenchido vence o default', () => {
  expect(debounceEfetivo(20_000, ENV)).toBe(20_000);
});

it('debounceEfetivo: 0 desliga a coalescência — não herda nem clampa', () => {
  expect(debounceEfetivo(0, ENV)).toBe(0);
});

it('debounceEfetivo: teto de 60s — valor ACIMA do teto é clamado no limite', () => {
  expect(TETO_DEBOUNCE_MS).toBe(60_000);
  expect(debounceEfetivo(60_000, ENV)).toBe(60_000);
  expect(debounceEfetivo(90_000, ENV)).toBe(60_000);
});

it('debounceEfetivo: valor NEGATIVO (dado sujo) clampa para 0, não quebra', () => {
  expect(debounceEfetivo(-5, ENV)).toBe(0);
});
