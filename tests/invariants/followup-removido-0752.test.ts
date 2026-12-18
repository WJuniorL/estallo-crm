import { readFileSync } from "node:fs";
import { join } from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { motivoDoErro, sql } from "./psql-transporte";

/**
 * O MOTOR DE FOLLOW-UP SAI DO BANCO — migration 0752.
 *
 * `pnpm test:db` aplica só o baseline, e o baseline já traz o 0752 no apêndice: o banco dos outros
 * invariantes nunca viu uma tabela `followup_*`. Por isso este arquivo monta, num banco próprio, o
 * estado de ANTES (prelude + baseline cortado no rótulo do apêndice), planta linhas nas tabelas e só
 * então aplica o `.sql` da migration — o texto que a produção recebe, não uma cópia.
 *
 * O que ele prova:
 *   - a guarda recusa (e nada é derrubado) com execução viva, com fluxo ativo e com fluxo publicado
 *     sem regra convertida;
 *   - com tudo convertido a migration aplica: as nove tabelas e as funções do motor somem, a guarda
 *     dos turnos de retorno em `job_queue` sobrevive, os avisos abertos do motor antigo são resolvidos
 *     e os demais ficam como estavam;
 *   - nenhuma função que sobrou cita tabela ou função que caiu (prova por catálogo);
 *   - reaplicar é inofensivo (idempotência).
 */

const RAIZ = process.cwd();
const PRELUDE = readFileSync(join(RAIZ, "scripts", "selfhost-prelude.sql"), "utf8");
const BASELINE = readFileSync(join(RAIZ, "supabase", "baseline.sql"), "utf8");
const MIGRATION = readFileSync(
  join(RAIZ, "supabase", "migrations", "20261217200000_0752_remove_tabelas_do_motor_followup.sql"),
  "utf8",
);
const MARCA_1 = "-- ---- O motor de Follow-up sai do banco, 1/2: funções reescritas (migration 0752) ----";
const MARCA_2 = "-- ---- O motor de Follow-up sai do banco, 2/2: guarda e remoção (migration 0752) ----";
const VARREDURA = "-- ---- VARREDURA anon";

const BANCO = "inv_followup_removido_0752";
const ORG = "75100000-0000-4000-8000-000000000001";
const CONTATO = "75100000-0000-4000-8000-0000000000c1";
const VERSAO = "75100000-0000-4000-8000-0000000000f1";
const PONTEIRO = "75100000-0000-4000-8000-0000000000a1";
const INSCRICAO = "75100000-0000-4000-8000-0000000000e1";

const TABELAS = [
  "followup_enrollment_events",
  "followup_enrollments",
  "followup_execution_attempt_jobs",
  "followup_execution_attempts",
  "followup_execution_effects",
  "followup_execution_steps",
  "followup_flow_pointers",
  "followup_flow_versions",
  "appointment_recovery_receipts",
];
const FUNCOES = [
  "fn_appointment_enrollment_current",
  "fn_appointment_inbound",
  "fn_appointment_recover",
  "fn_claim_due_followup_enrollments",
  "fn_enrollment_herda_contrato_da_versao",
  "fn_enrollment_superficie_coerente",
  "fn_expurgar_execucoes_de_automacao",
  "fn_expurgar_payloads_de_automacao",
  "fn_followup_apply_step",
  "fn_followup_execution_origin_immutable",
  "fn_followup_job_current",
  "fn_followup_patch",
  "fn_followup_protected_execution_ids",
  "fn_followup_revision",
  "fn_followup_snapshot_privacy_guard",
  "fn_followup_turno_descartado",
  "fn_publish_followup_flow_version",
  "fn_redigir_execucoes_ao_anonimizar_contato",
  "fn_redigir_payloads_execucao",
  "fn_superficie_do_fluxo_imutavel",
];

/** Roda no banco do arquivo, não no `postgres`. A marca separa a saída útil do ruído do psql. */
function noBanco(script: string): string {
  return sql(`\\c ${BANCO}\nset client_min_messages = warning;\n${script}`);
}

/** Valor de uma consulta de uma coluna/linha. Prefixa um marcador porque `sql()` apara a linha vazia final,
 * e um resultado vazio viraria o "SET" do `set client_min_messages`. */
function valor(consulta: string): string {
  const embrulhada = `select 'R:' || (${consulta.trim().replace(/;$/, "")});`;
  const linha = noBanco(embrulhada)
    .split("\n")
    .reverse()
    .find((l) => l.startsWith("R:"));
  if (linha === undefined) throw new Error("a consulta não devolveu a linha marcada: " + consulta.slice(0, 80));
  return linha.slice(2);
}

/** A migration inteira numa transação, como o runner faz: erro dela desfaz tudo, inclusive as funções reescritas. */
function aplicarMigration(): string {
  return noBanco(`begin;\n${MIGRATION}\ncommit;`);
}

function existem(nomes: string[], tipo: "tabela" | "funcao"): string[] {
  const lista = nomes.map((n) => `'${n}'`).join(",");
  const consulta =
    tipo === "tabela"
      ? `select coalesce(string_agg(c.relname, ',' order by c.relname), '')
           from pg_class c join pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'public' and c.relkind = 'r' and c.relname in (${lista});`
      : `select coalesce(string_agg(distinct p.proname, ',' order by p.proname), '')
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public' and p.proname in (${lista});`;
  const saida = valor(consulta);
  return saida === "" ? [] : saida.split(",");
}

function recusa(): string {
  try {
    aplicarMigration();
  } catch (err) {
    return motivoDoErro(err);
  }
  return "";
}

beforeAll(() => {
  // O estado de ANTES: o baseline sem as duas partes do apêndice (a 1/2 mora antes da varredura anon, a 2/2 no fim).
  const p1 = BASELINE.indexOf(MARCA_1);
  const p2 = BASELINE.indexOf(MARCA_2);
  const v = BASELINE.indexOf(VARREDURA, p1);
  if (p1 === -1 || p2 === -1 || v === -1) throw new Error("o apêndice da 0752 não está inteiro no baseline");
  const antes = BASELINE.slice(0, p1) + BASELINE.slice(v, p2);
  sql(`drop database if exists ${BANCO} with (force);\ncreate database ${BANCO};`);
  noBanco(["\\o /dev/null", PRELUDE, antes, "\\o"].join("\n"));
  // A policy do aviso da Central como a 0751 (departamentos) a deixou na produção: com o ramo que lê a inscrição do
  // motor. O baseline atual já não a tem (a final é a da 0752), então ela é plantada aqui, para a migration ter o que trocar.
  noBanco(`
-- O aviso da Central repete nome e trecho do assunto: segue o assunto.
drop policy if exists recorte_permissoes on public.agent_inbox_items;
create policy recorte_permissoes on public.agent_inbox_items as restrictive for all to authenticated
  using (
    organization_id in (select public.fn_orgs_sem_recorte())
    or (select public.fn_is_platform_admin())
    or case ref_kind
         when 'conversation' then exists (select 1 from public.conversations c where c.id = ref_id)
         when 'lead' then exists (select 1 from public.crm_leads l where l.id = ref_id)
         when 'contact' then exists (select 1 from public.contacts k where k.id = ref_id)
         when 'channel_session' then exists (select 1 from public.channel_sessions s where s.id = ref_id)
         when 'proposal' then exists (select 1 from public.crm_proposals p where p.id = ref_id)
         when 'agent_case' then exists (select 1 from public.agent_cases a where a.id = ref_id)
         when 'followup_enrollment' then exists (select 1 from public.followup_enrollments e where e.id = ref_id)
         else true end
  );
`);
  noBanco(`
    insert into public.organizations (id, slug, legal_name, display_name) values ('${ORG}', 'o0752', 'O 0752', 'O 0752');
    insert into public.contacts (id, organization_id, display_name) values ('${CONTATO}', '${ORG}', 'Cliente 0752');
    insert into public.followup_flow_versions (id, organization_id, graph) values ('${VERSAO}', '${ORG}', '{}'::jsonb);
    insert into public.followup_flow_pointers (id, organization_id, name, status, active_version_id)
      values ('${PONTEIRO}', '${ORG}', 'Fluxo 0752', 'disabled', '${VERSAO}');
    insert into public.followup_enrollments (id, organization_id, pointer_id, version_id, contact_id, current_node_id, status)
      values ('${INSCRICAO}', '${ORG}', '${PONTEIRO}', '${VERSAO}', '${CONTATO}', 'n1', 'active');
    insert into public.agent_inbox_items (organization_id, kind, title, status) values
      ('${ORG}', 'followup_sem_agente', 'aviso do motor antigo', 'open'),
      ('${ORG}', 'handoff', 'aviso que continua', 'open');
  `);
}, 240_000);

afterAll(() => {
  sql(`drop database if exists ${BANCO} with (force);`);
});

describe("migration 0752 — a guarda", () => {
  it("instrumento: as nove tabelas e as funções existem antes (senão o resto não prova nada)", () => {
    expect(existem(TABELAS, "tabela")).toHaveLength(TABELAS.length);
    expect(existem(FUNCOES, "funcao")).toHaveLength(FUNCOES.length);
  });

  it("recusa com execução viva, e nada é derrubado", () => {
    expect(recusa()).toContain("followup_ainda_tem_execucao_viva");
    expect(existem(TABELAS, "tabela")).toHaveLength(TABELAS.length);
  });

  it("recusa com fluxo ativo", () => {
    noBanco(`update public.followup_enrollments set status = 'cancelled' where id = '${INSCRICAO}';
             update public.followup_flow_pointers set status = 'active' where id = '${PONTEIRO}';`);
    expect(recusa()).toContain("followup_ainda_tem_fluxo_ativo");
    expect(existem(TABELAS, "tabela")).toHaveLength(TABELAS.length);
  });

  it("recusa fluxo publicado sem regra convertida", () => {
    noBanco(`update public.followup_flow_pointers set status = 'disabled' where id = '${PONTEIRO}';`);
    expect(recusa()).toContain("followup_fluxo_publicado_sem_conversao");
    expect(existem(TABELAS, "tabela")).toHaveLength(TABELAS.length);
  });
});

describe("migration 0752 — a aplicação", () => {
  it("aplica quando o fluxo já virou regra", () => {
    noBanco(`insert into public.automation_rules (organization_id, name, trigger_event, converted_from_flow_id)
             values ('${ORG}', 'Regra convertida', 'lead.created', '${PONTEIRO}');`);
    expect(recusa(), "a migration devia aplicar").toBe("");
  });

  it("derruba as nove tabelas e as vinte funções do motor", () => {
    expect(existem(TABELAS, "tabela")).toEqual([]);
    expect(existem(FUNCOES, "funcao")).toEqual([]);
  });

  it("⭐ nenhuma policy sobrevivente cita tabela do motor (a do aviso da Central, do recorte de permissões, citava)", () => {
    const citam = valor(
      `select coalesce(string_agg(tablename || '.' || policyname, ','), '') from pg_policies
        where schemaname = 'public' and (coalesce(qual, '') || coalesce(with_check, '')) ~ 'followup_(enrollment|execution|flow)|appointment_recovery';`,
    );
    expect(citam).toBe("");
    // e a policy do aviso continua lá, só sem o ramo do motor antigo
    expect(
      valor(`select count(*)::text from pg_policies where tablename = 'agent_inbox_items' and policyname = 'recorte_permissoes';`),
    ).toBe("1");
  });

  it("não deixa gatilho nenhum apontando para função do motor antigo", () => {
    const orfaos = valor(
      `select coalesce(string_agg(g.tgname, ','), '') from pg_trigger g join pg_class c on c.oid = g.tgrelid
        where not g.tgisinternal and c.relnamespace = 'public'::regnamespace
          and (g.tgname like 'followup\\_%' or g.tgname = 'trg_appointment_inbound');`,
    );
    expect(orfaos).toBe("");
    // `trg_followup_generation_job` (job_queue) sobrevive de propósito: guarda os turnos de retorno.
    expect(
      valor(`select count(*)::text from pg_trigger where tgname = 'trg_followup_generation_job' and not tgisinternal;`),
    ).toBe("1");
  });

  it("a guarda dos turnos de retorno em job_queue segue de pé: sessão de usuário não escreve followup_turn", () => {
    const motivo = (() => {
      try {
        noBanco(`
          begin;
          grant insert on public.job_queue to authenticated;
          set local role authenticated;
          select set_config('request.jwt.claims', '{"sub":"75100000-0000-4000-8000-0000000000b1","role":"authenticated"}', true);
          insert into public.job_queue (organization_id, kind, payload) values ('${ORG}', 'followup_turn', '{}'::jsonb);
          rollback;
        `);
        return "";
      } catch (err) {
        return motivoDoErro(err);
      }
    })();
    expect(motivo).toContain("followup_job_internal");
  });

  it("os avisos abertos do motor antigo foram resolvidos; os outros seguem abertos", () => {
    const saida = noBanco(
      `select kind || ':' || status from public.agent_inbox_items where organization_id = '${ORG}' order by kind;`,
    )
      .split("\n")
      .slice(-2);
    expect(saida).toEqual(["followup_sem_agente:resolved", "handoff:open"].sort());
  });

  it("⭐ nenhuma função que sobrou cita tabela ou função que caiu (o que quebraria só em runtime)", () => {
    const nomes = [...TABELAS, ...FUNCOES].map((n) => `'${n}'`).join(",");
    const citam = valor(
      `with caiu(nome) as (select unnest(array[${nomes}]))
       select coalesce(string_agg(p.proname || ' -> ' || c.nome, ';' order by p.proname), '')
         from pg_proc p join caiu c on p.prosrc ~ ('\\m' || c.nome || '\\M')
        where p.pronamespace = 'public'::regnamespace;`,
    );
    expect(citam, "função viva cita o que a 0752 derrubou").toBe("");
  });

  it("reaplicar a migration é inofensivo", () => {
    expect(recusa(), "a segunda aplicação devia passar sem erro").toBe("");
    expect(existem(TABELAS, "tabela")).toEqual([]);
  });
});
