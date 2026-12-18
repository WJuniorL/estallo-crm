import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * O MOTOR DE FOLLOW-UP NÃO VOLTA — unificação das automações, etapa 5 (17/12/2026).
 *
 * O motor antigo (`lib/followup/`, tabelas `followup_enrollments`, `followup_flow_*`, `followup_execution_*`,
 * os recibos de recuperação da agenda e as funções que só ele usava) saiu do código e do banco (migration
 * 0751). O que tem de continuar falso, em código que roda:
 *
 *   - importar `@/lib/followup/...`;
 *   - consultar uma das tabelas removidas (`.from("followup_...")` ou SQL em texto);
 *   - chamar por RPC uma das funções removidas.
 *
 * Comentário que cita o passado não conta: a cerca olha o que EXECUTA. Migrations, baseline, docs e o
 * `database.types.ts` (gerado) ficam de fora de propósito — são o histórico e o contrato do banco.
 */
const RAIZ = join(__dirname, "..", "..");
const PASTAS = ["app", "lib", "components", "hooks", "workers", "scripts"];
const EXTENSOES = /\.(ts|tsx|mjs|cjs|sh)$/;
const FORA = /(\.test\.tsx?$|[\\/]database\.types\.ts$|[\\/]node_modules[\\/])/;

const TABELAS = String.raw`(?:followup_(?:enrollment_events|enrollments|execution_attempt_jobs|execution_attempts|execution_effects|execution_steps|flow_pointers|flow_versions)|appointment_recovery_receipts)`;
const FUNCOES = String.raw`(?:fn_appointment_(?:enrollment_current|recover)|fn_claim_due_followup_enrollments|fn_expurgar_(?:execucoes|payloads)_de_automacao|fn_followup_(?:apply_step|patch|job_current|protected_execution_ids|turno_descartado)|fn_publish_followup_flow_version|fn_redigir_payloads_execucao)`;

const PADROES: Array<[string, RegExp]> = [
  ["import de @/lib/followup", /from\s+["'`]@\/lib\/followup[/"'`]/],
  ["import relativo de lib/followup", /from\s+["'`](?:\.\.?\/)+(?:lib\/)?followup\//],
  ["consulta .from() de tabela removida", new RegExp(String.raw`\.from\(\s*["'\`]${TABELAS}["'\`]`)],
  ["SQL em texto sobre tabela removida", new RegExp(String.raw`\b(?:from|join|into|update|delete\s+from)\s+(?:public\.)?${TABELAS}\b`, "i")],
  ["RPC de função removida", new RegExp(String.raw`(?:rpc\(\s*["'\`]|select\s+(?:public\.)?)${FUNCOES}\b`, "i")],
];

function arquivos(dir: string): string[] {
  const saida: string[] = [];
  for (const nome of readdirSync(dir)) {
    if (nome === "node_modules" || nome === ".next") continue;
    const caminho = join(dir, nome);
    const st = statSync(caminho);
    if (st.isDirectory()) saida.push(...arquivos(caminho));
    else if (EXTENSOES.test(nome) && !FORA.test(caminho)) saida.push(caminho);
  }
  return saida;
}

const ALVOS = PASTAS.flatMap((p) => arquivos(join(RAIZ, p)));

/** Tira comentários de linha e de bloco: a cerca olha o que executa, não o que a prosa lembra. */
function semComentarios(texto: string): string {
  return texto.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");
}

describe("o motor de Follow-up não volta", () => {
  it("instrumento: a varredura enxerga código (senão o teste passa medindo o vazio)", () => {
    expect(ALVOS.length).toBeGreaterThan(300);
  });

  it("instrumento: cada padrão reprova a forma que quer pegar", () => {
    const amostras: Record<string, string> = {
      "import de @/lib/followup": `import { x } from "@/lib/followup/engine";`,
      "import relativo de lib/followup": `import { x } from "../../lib/followup/engine";`,
      "consulta .from() de tabela removida": `await admin.from("followup_enrollments").select("id");`,
      "SQL em texto sobre tabela removida": "select 1 from public.followup_flow_pointers where id = $1",
      "RPC de função removida": `await db.rpc("fn_followup_patch", {});`,
    };
    for (const [nome, re] of PADROES) expect(re.test(amostras[nome]!), nome).toBe(true);
  });

  it("nenhum código que roda volta ao motor removido", () => {
    const achados: string[] = [];
    for (const arquivo of ALVOS) {
      const texto = semComentarios(readFileSync(arquivo, "utf8"));
      for (const [nome, re] of PADROES) {
        if (re.test(texto)) achados.push(`${relative(RAIZ, arquivo).split(sep).join("/")} — ${nome}`);
      }
    }
    expect(achados, "o motor de Follow-up foi removido na migration 0751; use Automações (lib/automation)").toEqual([]);
  });
});
