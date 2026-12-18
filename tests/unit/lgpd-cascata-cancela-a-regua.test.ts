/**
 * AS AUTOMAÇÕES PARAM DE CORRER PARA QUEM PEDIU PARA SER ESQUECIDO.
 *
 * (Nasceu na issue #701 com a régua de recuperação do motor de Follow-up; desde a unificação das
 * automações o passo é o mesmo, sobre as execuções do motor de Regras.)
 *
 * A cascata de LGPD redige contato, leads e atividades; uma automação que espera e continua depois
 * disso manda mensagem a quem exerceu o direito de ser esquecido. O gatilho de banco
 * `fn_redigir_automacoes_do_contato_anonimizado` cobre a TRANSIÇÃO; a retomada
 * (`lgpd.anonymize_catchup`) alcança quem já estava anonimizado e não dispara gatilho — por isso o
 * passo mora também em `lib/lgpd/cascata.ts`, a unidade que as duas bocas (a rota e o varredor
 * diário do cron de retenção) compartilham. Três propriedades o tornam seguro rodar todo dia:
 *
 *   1. CANCELA a execução viva do contato (senão a causa continua de pé);
 *   2. NÃO toca em execução de outro contato nem de outra organização — o client do cron é service
 *      role, que bypassa a RLS, e o filtro de org é à mão justamente por isso;
 *   3. é IDEMPOTENTE — a segunda passada não encontra execução viva e não escreve nada.
 */
import { describe, expect, it } from "vitest";

import {
  type ClienteDaCascata,
  completarRedacaoDoContato,
  varrerRedacoesIncompletas,
} from "@/lib/lgpd/cascata";

const ORG = "22222222-2222-4222-8222-222222222222";
const OUTRA_ORG = "44444444-4444-4444-8444-444444444444";
const CONTATO = "contacts:a";
const OUTRO_CONTATO = "contacts:b";

/** O motivo é pinado por VALOR: vocabulário de auditoria não é detalhe interno. */
const MOTIVO = "lgpd_anonimizado";

interface Linha {
  id: string;
  organization_id: string;
  contact_id?: string | null;
  title?: string | null;
  payload?: unknown;
  is_anonymized?: boolean;
  status?: string | null;
  cancel_reason?: string | null;
  next_eval_at?: string | null;
  claimed_until?: string | null;
  completed_at?: string | null;
  holds_contact?: boolean;
}

interface Escrita {
  tabela: string;
  patch: Record<string, unknown>;
  alvos: string[];
}

/**
 * Um PostgREST de mentira com linhas de VERDADE, que APLICA o UPDATE.
 *
 * Aplicar importa: sem isso, "a segunda passada não escreve" passaria por
 * vacuidade — a segunda leitura veria o mesmo estado vivo da primeira, e o teste
 * não distinguiria idempotência de dublê amnésico. É o mesmo dublê de
 * `lgpd-varredura-completa-a-cascata`, e o `id` carrega a tabela (`tabela:x`)
 * porque ele guarda tudo numa lista só.
 */
function banco(linhas: Linha[]) {
  const escritas: Escrita[] = [];

  const aplicar = (tabela: string, patch: Record<string, unknown>, alvos: Linha[]) => {
    escritas.push({ tabela, patch, alvos: alvos.map((l) => l.id) });
    for (const l of alvos) Object.assign(l, patch);
  };

  const cliente = {
    from(tabela: string) {
      const casar = (filtros: Array<[string, unknown]>, dentros: Array<[string, string[]]>): Linha[] =>
        linhas.filter((l) => {
          if ((l.id.split(":")[0] ?? "") !== tabela) return false;
          for (const [col, val] of filtros) {
            if ((l as unknown as Record<string, unknown>)[col] !== val) return false;
          }
          // Os `.in()` desta cascata vêm em colunas diferentes — `status` no SELECT
          // das execuções e `id` + `status` no UPDATE. Um dublê que ignorasse a
          // coluna casaria as duas na errada e daria verde falso.
          for (const [col, vals] of dentros) {
            const valor = (l as unknown as Record<string, string | undefined>)[col];
            if (valor === undefined || !vals.includes(valor)) return false;
          }
          return true;
        });

      const construir = (modo: "select" | "update", patch: Record<string, unknown>) => {
        const filtros: Array<[string, unknown]> = [];
        const dentros: Array<[string, string[]]> = [];
        let teto: number | null = null;
        const q: Record<string, unknown> = {
          eq: (col: string, val: unknown) => {
            filtros.push([col, val]);
            return q;
          },
          in: (col: string, vals: string[]) => {
            dentros.push([col, vals]);
            return q;
          },
          // `.not(col, "is", null)` do passo da transcrição (0497): este arquivo
          // não planta mensagem, então a tabela nunca casa e o filtro só precisa existir.
          not: () => q,
          limit: (n: number) => {
            teto = n;
            return q;
          },
          then: (r: (v: unknown) => unknown) => {
            let achadas = casar(filtros, dentros);
            if (teto !== null) achadas = achadas.slice(0, teto);
            if (modo === "update") {
              aplicar(tabela, patch, achadas);
              return Promise.resolve({ error: null }).then(r);
            }
            return Promise.resolve({ data: achadas, error: null }).then(r);
          },
        };
        return q;
      };

      return {
        select: () => construir("select", {}),
        update: (patch: Record<string, unknown>) => construir("update", patch),
      };
    },
  } as unknown as ClienteDaCascata;

  return { cliente, escritas, linhas };
}

/** Contato já anonimizado, como a linha que a varredura encontra no banco. */
function contatoAnonimizado(sufixo = "a", org = ORG): Linha {
  return { id: `contacts:${sufixo}`, organization_id: org, is_anonymized: true };
}

function matricula(
  sufixo: string,
  status: string,
  { org = ORG, contactId = CONTATO }: { org?: string; contactId?: string } = {},
): Linha {
  return {
    id: `automation_rule_runs:${sufixo}`,
    organization_id: org,
    contact_id: contactId,
    status,
    next_eval_at: "2026-09-01T10:00:00.000Z",
    claimed_until: "2026-09-01T10:05:00.000Z",
  };
}

/** As escritas nas execuções, que é o que este arquivo vigia. */
function escritasNasExecucoes(alvo: ReturnType<typeof banco>): Escrita[] {
  return alvo.escritas.filter((e) => e.tabela === "automation_rule_runs");
}

describe("a cascata cancela as automações vivas do contato", () => {
  it("⭐ execução viva do contato anonimizado é cancelada — é a causa, não o sintoma", async () => {
    const alvo = banco([
      contatoAnonimizado(),
      matricula("e1", "running"),
      matricula("e2", "waiting"),
      matricula("e3", "waiting_reply"),
      // `paused` é a quarta janela de status vivo: se o vocabulário do cancelamento divergir do
      // claim do worker, sobra execução viva para trás.
      matricula("e4", "paused"),
    ]);

    await completarRedacaoDoContato(alvo.cliente, { id: CONTATO, organizationId: ORG });

    const escritas = escritasNasExecucoes(alvo);
    expect(escritas, "a automação continuou correndo para o contato anonimizado").toHaveLength(1);
    expect(escritas[0]!.alvos.sort()).toEqual([
      "automation_rule_runs:e1",
      "automation_rule_runs:e2",
      "automation_rule_runs:e3",
      "automation_rule_runs:e4",
    ]);
    expect(escritas[0]!.patch.status).toBe("cancelled");
    expect(escritas[0]!.patch.cancel_reason).toBe(MOTIVO);
    // Sem soltar o relógio, o lease e a reserva do contato, a linha cancelada continua parecendo
    // reivindicável: é o `next_eval_at`/`claimed_until` que o claim filtra.
    expect(escritas[0]!.patch.next_eval_at).toBeNull();
    expect(escritas[0]!.patch.claimed_until).toBeNull();
    expect(escritas[0]!.patch.holds_contact).toBe(false);
    expect(typeof escritas[0]!.patch.completed_at).toBe("string");

    // A auditoria registra o que foi tocado de verdade — a linha
    // `lgpd.anonymize_catchup` deixaria de citar a automação se ela não entrasse aqui.
    expect(escritas[0]!.patch).toHaveProperty("completed_at");
  });

  it("⭐ execução de OUTRO contato e de OUTRA organização não é tocada", async () => {
    const alvo = banco([
      contatoAnonimizado(),
      contatoAnonimizado("b"),
      contatoAnonimizado("z", OUTRA_ORG),
      matricula("e1", "running"),
      matricula("e2", "running", { contactId: OUTRO_CONTATO }),
      matricula("e3", "running", { org: OUTRA_ORG }),
    ]);

    await completarRedacaoDoContato(alvo.cliente, { id: CONTATO, organizationId: ORG });

    const escritas = escritasNasExecucoes(alvo);
    expect(escritas, "cancelou execução alheia").toHaveLength(1);
    expect(escritas[0]!.alvos).toEqual(["automation_rule_runs:e1"]);
  });

  it("⭐ execução já terminal não é reescrita — a varredura diária não grava sobre dado certo", async () => {
    const alvo = banco([
      contatoAnonimizado(),
      matricula("e1", "completed"),
      matricula("e2", "cancelled"),
      matricula("e3", "failed"),
    ]);

    const r = await completarRedacaoDoContato(alvo.cliente, { id: CONTATO, organizationId: ORG });

    expect(escritasNasExecucoes(alvo), "reescreveu execução que já tinha terminado").toEqual([]);
    expect(r.tabelas).not.toContain("automation_rule_runs");
  });

  it("⭐ a segunda passada não escreve — idempotência é o que torna o cron diário seguro", async () => {
    const alvo = banco([contatoAnonimizado(), matricula("e1", "running")]);

    await completarRedacaoDoContato(alvo.cliente, { id: CONTATO, organizationId: ORG });
    const depoisDaPrimeira = escritasNasExecucoes(alvo).length;
    await completarRedacaoDoContato(alvo.cliente, { id: CONTATO, organizationId: ORG });
    await completarRedacaoDoContato(alvo.cliente, { id: CONTATO, organizationId: ORG });

    expect(escritasNasExecucoes(alvo), "a execução foi cancelada mais de uma vez").toHaveLength(depoisDaPrimeira);
  });

  it("⭐ `tabelas` cita a automação quando ela foi tocada", async () => {
    const alvo = banco([contatoAnonimizado(), matricula("e1", "running")]);

    const r = await completarRedacaoDoContato(alvo.cliente, { id: CONTATO, organizationId: ORG });

    expect(r.tabelas).toContain("automation_rule_runs");
  });

  it("⭐ a varredura do cron alcança a automação do contato que ficou pela metade", async () => {
    // A retomada existe para curar cascata interrompida: o contato anonimizado de ontem tem
    // execução viva e resíduo de lead. É por esta porta que o conserto o alcança.
    const alvo = banco([
      contatoAnonimizado(),
      { id: "crm_leads:1", organization_id: ORG, contact_id: CONTATO, title: "Orçamento com PII" },
      matricula("e1", "running"),
    ]);

    const r = await varrerRedacoesIncompletas(alvo.cliente);

    expect(r.completados).toHaveLength(1);
    const escritas = escritasNasExecucoes(alvo);
    expect(escritas, "o cron completou o resíduo e deixou a automação correndo").toHaveLength(1);
    expect(escritas[0]!.alvos).toEqual(["automation_rule_runs:e1"]);
  });
});
