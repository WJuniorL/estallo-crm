import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { beforeAll, describe, expect, it } from "vitest";

/**
 * FUSÃO POR NONO DÍGITO COM ROTEIRO VIVO NOS DOIS CONTATOS (0745).
 *
 * O roteiro mudou para `service_script_runs`. O bloco do baseline que reaponta
 * as tabelas na fusão roda a cada `update.sh`: reapontar sem deduplicar o
 * roteiro vivo daria 23505 (`idx_service_script_runs_um_vivo`) e o comando
 * inteiro falharia. O teste executa os comandos REAIS lidos do baseline.
 */

const container = process.env.TEST_DB_CONTAINER;
if (!container) throw new Error("TEST_DB_CONTAINER not set — rode via `pnpm test:db`");
const containerName: string = container;

function sql(script: string): string {
  return execFileSync(
    "docker",
    ["exec", "-i", containerName, "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-tA", "-f", "-"],
    { input: script, encoding: "utf8" },
  ).trim();
}

const ORG = "07450000-0000-4000-8000-00000000000a";
const SCRIPT = "07450000-3333-4000-8000-00000000000a";
const VERSAO = "07450000-4444-4000-8000-00000000000a";
const SEM_NONO = "07450000-5555-4000-8000-000000000012";
const COM_NONO = "07450000-5555-4000-8000-000000000013";

const DEFINICAO = JSON.stringify({
  passos: [
    { id: "c1", tipo: "pergunta", key: "nome_completo", label: "Nome completo", type: "text", required: true, permite_correcao: true },
  ],
});

beforeAll(() => {
  sql(`
    insert into public.organizations (id, slug, legal_name, display_name)
      values ('${ORG}', 'roteiro-0745-fusao', 'Roteiro Fusão 0745', 'Roteiro Fusão 0745');
    insert into public.service_scripts (id, organization_id, name) values ('${SCRIPT}', '${ORG}', 'Cadastro');
    insert into public.service_script_versions (id, organization_id, script_id, definition)
      values ('${VERSAO}', '${ORG}', '${SCRIPT}', '${DEFINICAO}'::jsonb);
    update public.service_scripts set status = 'active', active_version_id = '${VERSAO}' where id = '${SCRIPT}';
  `);
});

/** Do `with vivos` do roteiro até o reapontamento — os comandos reais do baseline. */
function comandosDoBaseline(): string {
  const texto = readFileSync(join(process.cwd(), "supabase", "baseline.sql"), "utf8");
  const ini = texto.lastIndexOf("with vivos as (\n  select r.id, r.organization_id,");
  const marca = "update public.service_script_runs t set contact_id = c.is_merged_into";
  const fimMarca = texto.indexOf(marca, ini);
  expect(ini).toBeGreaterThan(0);
  expect(fimMarca).toBeGreaterThan(ini);
  return texto.slice(ini, texto.indexOf(";\n", fimMarca) + 1);
}

function eventos(): string {
  return sql(`
    select count(*) from public.service_script_events ev
      join public.service_script_runs r on r.id = ev.run_id
     where r.contact_id = '${COM_NONO}' and ev.event_type = 'roteiro_cancelado';`);
}

describe("fusão por nono dígito com roteiro vivo nos dois contatos (update.sh)", () => {
  it("⭐ fica o roteiro mais novo, o excedente é encerrado com evento, e o reapontamento não dá 23505", () => {
    sql(`
      insert into public.contacts (id, organization_id, name, phone_number) values
        ('${SEM_NONO}', '${ORG}', 'Contato 12', '+551188887777'),
        ('${COM_NONO}', '${ORG}', 'Contato 13', '+5511988887777');
      insert into public.service_script_runs
        (organization_id, script_id, version_id, contact_id, status, started_at)
      values
        ('${ORG}', '${SCRIPT}', '${VERSAO}', '${SEM_NONO}', 'collecting', now() - interval '2 days'),
        ('${ORG}', '${SCRIPT}', '${VERSAO}', '${COM_NONO}', 'collecting', now() - interval '1 day');
      update public.contacts set is_merged_into = '${COM_NONO}', merged_at = now() where id = '${SEM_NONO}';
    `);
    sql(comandosDoBaseline());
    expect(sql(`select count(*) from public.service_script_runs where contact_id = '${COM_NONO}' and status = 'collecting';`)).toBe("1");
    expect(
      sql(`select count(*) from public.service_script_runs
            where contact_id = '${COM_NONO}' and status = 'cancelled' and cancel_reason = 'nono_digito_merge'
              and started_at < now() - interval '36 hours';`),
    ).toBe("1");
    expect(eventos()).toBe("1");
  });

  it("reaplicar (o próximo update.sh) não muda nada", () => {
    sql(comandosDoBaseline());
    expect(eventos()).toBe("1");
    expect(sql(`select count(*) from public.service_script_runs where contact_id = '${COM_NONO}' and status = 'collecting';`)).toBe("1");
  });
});
