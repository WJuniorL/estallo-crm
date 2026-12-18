/**
 * Medição do pior caso da janela de rajada — janela DESLIZANTE com teto.
 *
 * O que a medição mostra (o `decidirRajada` de verdade, com fila falsa fazendo o
 * papel do banco e do UPDATE que empurra o `run_after`):
 *
 *   - cada mensagem de carona REINICIA a janela: quem escreve picado é esperado
 *     até terminar, e a rajada inteira vira UM turno;
 *   - o preço é a espera: a primeira mensagem do lote espera a rajada toda mais a
 *     janela — por isso há o teto (`TETO_RAJADA_MS`, 50s desde a primeira);
 *   - contato que nunca para de escrever é respondido no teto, e o que vem depois
 *     abre janela nova — o atendimento não fica refém de quem digita sem parar;
 *   - o teto real continua sendo a LANE: enquanto o turno anterior roda, o job
 *     novo não pode ser claimado (o claim não abre dois jobs do mesmo contato).
 *
 * (Até a #1390 a janela era deslizante sem teto; foi ancorada; agora é deslizante
 * COM teto, e estes números são o contrato.)
 *
 * Determinístico de propósito: relógio fixo, fila falsa, nada de timer real.
 */
import { expect, it, vi } from 'vitest';
import type pg from 'pg';

import { decidirRajada } from './debounce';

const alvo = { organizationId: 'org1', contactId: 'contato1' };
const T0 = 1_700_000_000_000;

interface JobNaFila {
  id: string;
  status: 'pending' | 'running' | 'done';
  criadoEm: number;
  runAfter: number;
  held: boolean;
  claimedEm: number;
  terminaEm: number;
  mensagens: number;
}

interface Cenario {
  debounceMs: number;
  intervaloDePollMs: number;
  cadenciaMs: number;
  turnoMs: number;
  quantasMensagens: number;
}

interface Resumo {
  turnos: number;
  mensagens: number;
  maiorEsperaMs: number;
  mediaEsperaMs: number;
  maiorLote: number;
}

/** Relógio do cenário: mensagens numa cadência fixa, claim no tick do drain. */
async function simular(c: Cenario): Promise<Resumo> {
  const fila: JobNaFila[] = [];
  const chegadas: { jobId: string; em: number }[] = [];
  let agora = T0;
  let proximoId = 1;

  const pool = {
    query: vi.fn().mockImplementation((sql: string, params: unknown[]) => {
      if (!sql.includes('update job_queue')) throw new Error(`consulta inesperada: ${sql}`);
      if (String(params[1]) !== alvo.contactId) throw new Error('consulta de carona no contato errado');
      const [, , debounceMs, teto] = params as [string, string, number, number];
      const job = fila.find(
        (j) => j.status === 'pending' && j.runAfter > agora && !j.held,
      );
      if (job === undefined) return { rows: [] };
      // O UPDATE do banco: a janela só anda para a frente e nunca passa do teto.
      job.runAfter = Math.max(job.runAfter, Math.min(agora + debounceMs, job.criadoEm + teto));
      return { rows: [{ id: job.id }] };
    }),
  } as unknown as pg.Pool;

  /** Tick do drain: fecha o que terminou e claima a lane que está livre. */
  const tick = (): void => {
    for (const j of fila) {
      if (j.status === 'running' && j.terminaEm <= agora) j.status = 'done';
    }
    for (const j of fila) {
      if (j.status !== 'pending' || j.runAfter > agora) continue;
      if (fila.some((o) => o.status === 'running')) continue;
      j.status = 'running';
      j.claimedEm = agora;
      j.terminaEm = agora + c.turnoMs;
    }
  };

  const mensagensEm = new Set(
    Array.from({ length: c.quantasMensagens }, (_, i) => T0 + i * c.cadenciaMs),
  );
  const fimDoHorizonte =
    T0 + c.quantasMensagens * c.cadenciaMs + c.turnoMs * (c.quantasMensagens + 1) + c.debounceMs * 2;
  const tempos = new Set<number>();
  for (let t = T0; t <= fimDoHorizonte; t += c.intervaloDePollMs) tempos.add(t);
  for (const t of mensagensEm) tempos.add(t);

  for (const t of [...tempos].sort((a, b) => a - b)) {
    agora = t;
    tick();
    if (!mensagensEm.has(t)) continue;
    const decisao = await decidirRajada(pool, alvo, c.debounceMs, agora);
    if (decisao.tipo === 'coalescido') {
      const job = fila.find((j) => j.id === decisao.jobId);
      if (job === undefined) throw new Error('carona em job que não existe');
      job.mensagens += 1;
      chegadas.push({ jobId: job.id, em: agora });
    } else {
      const job: JobNaFila = {
        id: `job-${proximoId++}`,
        status: 'pending',
        criadoEm: agora,
        runAfter: decisao.runAfter?.getTime() ?? agora,
        held: false,
        claimedEm: 0,
        terminaEm: 0,
        mensagens: 1,
      };
      fila.push(job);
      chegadas.push({ jobId: job.id, em: agora });
    }
  }

  // Esvazia a fila no relógio do cenário — nenhuma espera fica de fora.
  while (fila.some((j) => j.status !== 'done')) {
    agora += c.intervaloDePollMs;
    tick();
  }

  const esperas = chegadas.map((m) => {
    const job = fila.find((j) => j.id === m.jobId);
    if (job === undefined) throw new Error('mensagem sem job');
    return job.claimedEm - m.em;
  });

  return {
    turnos: fila.length,
    mensagens: chegadas.length,
    maiorEsperaMs: Math.max(...esperas),
    mediaEsperaMs: Math.round(esperas.reduce((soma, e) => soma + e, 0) / esperas.length),
    maiorLote: Math.max(...fila.map((j) => j.mensagens)),
  };
}

/** Contato falante: uma mensagem a cada segundo, janela de 2s, poll de 1s. */
const base = { debounceMs: 2_000, intervaloDePollMs: 1_000, cadenciaMs: 1_000 };

it('mede a rajada que cabe no teto: uma mensagem por segundo vira UM turno, que sai 2s depois da última', async () => {
  const resumo = await simular({ ...base, quantasMensagens: 24, turnoMs: 1_500 });
  // Medido: 24 mensagens em 23s cabem no teto — um turno, claimado 2s depois da
  // última (25s para a 1ª mensagem). É o preço de deslizar: quem escreve picado
  // espera até terminar, e recebe UMA resposta.
  expect(resumo).toEqual({ turnos: 1, mensagens: 24, maiorEsperaMs: 25_000, mediaEsperaMs: 13_500, maiorLote: 24 });
});

it('mede o teto: contato que nunca para é respondido aos 50s e o resto abre janela nova', async () => {
  const resumo = await simular({ ...base, quantasMensagens: 120, turnoMs: 1_500 });
  // Medido: 120 mensagens em 2 min viram 3 turnos (50 + 50 + 20). Ninguém espera
  // mais que o teto de 50s contado da primeira — sem teto seriam 1 turno só, 121s
  // depois da 1ª mensagem.
  expect(resumo).toEqual({ turnos: 3, mensagens: 120, maiorEsperaMs: 50_000, mediaEsperaMs: 23_167, maiorLote: 50 });
});

it('mede a rajada com turno longo: o teto continua sendo a lane', async () => {
  const resumo = await simular({ ...base, quantasMensagens: 120, turnoMs: 70_000 });
  // Medido: com o turno de 70s segurando a lane, o job seguinte espera o turno
  // acabar — o teto vale para a JANELA, não para a fila atrás de turno lento.
  expect(resumo).toEqual({ turnos: 3, mensagens: 120, maiorEsperaMs: 90_000, mediaEsperaMs: 43_000, maiorLote: 50 });
});

it('mede a rajada apertada: 12 mensagens em 2,2s viram um turno só', async () => {
  const resumo = await simular({
    debounceMs: 2_000,
    intervaloDePollMs: 1_000,
    cadenciaMs: 200,
    turnoMs: 3_000,
    quantasMensagens: 12,
  });
  // Medido: 12 mensagens em 2,2s viram 1 turno (antes, ancorada, eram 2). É para
  // isto que a janela existe: sem ela seriam 12 turnos e 12× o custo de LLM.
  expect(resumo).toEqual({ turnos: 1, mensagens: 12, maiorEsperaMs: 5_000, mediaEsperaMs: 3_900, maiorLote: 12 });
});
