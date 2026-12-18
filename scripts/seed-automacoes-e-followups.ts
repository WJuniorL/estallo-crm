/**
 * Seed de demonstração: AUTOMAÇÕES em estados variados (o nome do arquivo guarda o tempo em que
 * ele também semeava o Follow-up, motor removido).
 *
 * ─── Por que existe ─────────────────────────────────────────────────────────
 *
 * Uma auditoria de VPS não conseguiu validar execução ponta a ponta de nenhum
 * dos dois: "não há automações cadastradas", "não há inscrições de Follow-up
 * para validar disparos reais". A lacuna não era só da instalação — era do
 * repositório: dos 27 seeders em `scripts/`, **nenhum** cria `automation_rules`
 * nem fluxo de follow-up. O único script que insere regra
 * (`scripts/repro-automacao-nao-envia.ts`) a apaga no fim, e as dez specs de
 * follow-up constroem tudo pela UI — o que prova o construtor e deixa as telas
 * de LISTA nascendo vazias em toda verificação visual.
 *
 * Tela vazia passa em qualquer teste. É o falso verde mais barato que existe.
 *
 * ─── O que ele NÃO faz, e o que o estado dele FAZ ───────────────────────────
 *
 * O script não dispara nada nem envia mensagem. Mas o estado que ele deixa é
 * ATIVO — é o padrão dos seeds irmãos (`seed-e2e-acervo`, `seed-e2e-agenda`,
 * `seed-e2e-credentials`, `seed-e2e-followup-agent` gravam `is_active: true`), e
 * uma demonstração desligada não demonstra execução. Então, quando o motor rodar
 * na organização do `.e2e-creds.json`:
 *   • lead criado com a etiqueta `vip` ganha `prioridade` e vai para o gerente;
 *   • mensagem com "orçamento" etiqueta o contato;
 *
 * ─── Onde grava, e por que recusa destino remoto ────────────────────────────
 *
 * Grava onde `credenciaisSupabaseDeTeste()` apontar: o ambiente, ou o
 * `.env.local` — que num checkout de trabalho aponta para PRODUÇÃO. Os seeds
 * irmãos só ANUNCIAM o destino (`anunciarDestino`); este também recusa um
 * destino que não seja local, porque o que ele cria age sozinho (regras e
 * follow-up ativos) e nenhum fluxo automatizado precisa dele fora da máquina.
 * Quem quer mesmo semear um Supabase remoto (a auditoria de uma VPS, por
 * exemplo) passa `--permitir-remoto` e lê o aviso impresso antes.
 *
 * Roda SÓ por comando manual: nenhum `install.sh`, `update.sh`,
 * `bootstrap-owner.ts`, script do `package.json` ou workflow o chama.
 *
 * ─── Idempotente ────────────────────────────────────────────────────────────
 *
 * Tudo é procurado antes de ser criado, por chave natural: regra por
 * `(organization_id, name)`, ponteiro pela `unique (organization_id, name)` que
 * a tabela já tem, contato por `(organization_id, phone_number)`. Rodar N vezes
 * dá o mesmo estado.
 *
 * Roda depois de `scripts/seed-crm-vivo.ts` (precisa do `.e2e-creds.json` e do
 * pipeline dele para a ação `create_or_move_lead` apontar para algo real).
 *
 * Run: npx tsx scripts/seed-automacoes-e-followups.ts [--permitir-remoto]
 */

import { createClient } from "@supabase/supabase-js";
import * as fs from "node:fs";
import * as path from "node:path";

import {
  historicoDeDemonstracao,
  regrasDeDemonstracao,
} from "./lib/automacoes-de-demonstracao";
import { anunciarDestino, credenciaisSupabaseDeTeste, destinoEhLocal } from "./lib/env-de-teste";
import { textoDoResumo, type EstadoDaDemonstracao } from "./lib/resumo-do-seed-de-demonstracao";

// `process.env` VENCE o `.env.local` (ver scripts/lib/env-de-teste.ts).
const credenciais = credenciaisSupabaseDeTeste();
anunciarDestino("seed-automacoes-e-followups", credenciais);

// Só a URL decide: este script fala apenas com a API do Supabase (admin client)
// e nunca abre `pg.Pool`, então o `dbUrl` não é destino dele.
if (!destinoEhLocal(credenciais.url) && !process.argv.includes("--permitir-remoto")) {
  console.error(
    `[seed-automacoes-e-followups] recusado: ${credenciais.url} não é local, e este seed cria ` +
      "regras de automação e follow-up ATIVOS. Para gravar mesmo assim, rode de novo com " +
      "--permitir-remoto.",
  );
  process.exit(2);
}

const admin = createClient(credenciais.url, credenciais.serviceRole, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const CREDS_PATH = path.join(process.cwd(), ".e2e-creds.json");
const HORA = 3_600_000;

interface Creds {
  org_id: string;
  users: Record<string, { id: string }>;
  crm_vivo?: { pipeline_id?: string; stage_ids?: Record<string, string> };
}

function daqui(ms: number): string {
  return new Date(Date.now() + ms).toISOString();
}

// ════════════════════════════════════════════════════════════════════════════
// AUTOMAÇÕES
// ════════════════════════════════════════════════════════════════════════════

/**
 * As regras vêm de `scripts/lib/automacoes-de-demonstracao.ts`, onde um teste as
 * passa pelo schema da API e pelo avaliador de condições do motor. Devolve o id
 * de cada regra pelo NOME, que é a chave natural do seed, e quantas esta rodada criou.
 */
async function semearAutomacoes(
  orgId: string,
  pipelineId: string | null,
  stageId: string | null,
  managerId: string,
): Promise<{ ids: Map<string, string>; criadas: number }> {
  const ids = new Map<string, string>();
  let criadas = 0;

  for (const regra of regrasDeDemonstracao({ pipelineId, stageId, managerId })) {
    const { data: existente } = await admin
      .from("automation_rules")
      .select("id")
      .eq("organization_id", orgId)
      .eq("name", regra.name)
      .maybeSingle();

    if (existente) {
      ids.set(regra.name, (existente as { id: string }).id);
      continue;
    }

    const { data, error } = await admin
      .from("automation_rules")
      .insert({ organization_id: orgId, is_active: true, ...regra })
      .select("id")
      .single();
    if (error) throw new Error(`regra "${regra.name}": ${error.message}`);
    ids.set(regra.name, (data as { id: string }).id);
    criadas += 1;
  }

  return { ids, criadas };
}

/**
 * Histórico com os TRÊS desfechos que a aba Atividade distingue.
 *
 * A aba Atividade (`app/app/webhooks/_components/ActivityTab.tsx`) lê
 * `automation_rule_runs`, e uma lista só com `success` não prova que a tela sabe
 * mostrar um erro — que é justamente a linha que alguém vai procurar quando
 * disser "a automação não funcionou". Cada execução descreve as ações da regra
 * a que pertence (ver `historicoDeDemonstracao`).
 */
async function semearHistorico(
  orgId: string,
  ruleIds: Map<string, string>,
  managerId: string,
): Promise<number> {
  const { count } = await admin
    .from("automation_rule_runs")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", orgId);
  if ((count ?? 0) > 0) return 0; // já semeado

  const linhas = historicoDeDemonstracao(managerId).map((execucao) => {
    const ruleId = ruleIds.get(execucao.regra);
    if (!ruleId) throw new Error(`histórico aponta para a regra "${execucao.regra}", que não foi semeada`);
    return {
      organization_id: orgId,
      rule_id: ruleId,
      status: execucao.status,
      actions_result: execucao.actions_result,
      created_at: daqui(-execucao.horasAtras * HORA),
    };
  });

  const { error } = await admin.from("automation_rule_runs").insert(linhas);
  if (error) throw new Error(`histórico de automação: ${error.message}`);
  return linhas.length;
}

// ════════════════════════════════════════════════════════════════════════════

async function contar(consulta: PromiseLike<{ count: number | null; error: { message: string } | null }>, oQue: string) {
  const { count, error } = await consulta;
  if (error) throw new Error(`contar ${oQue}: ${error.message}`);
  return count ?? 0;
}

/**
 * O que EXISTE depois da rodada — relido do banco, não somado do que ela gravou.
 * Numa rodada repetida nada é criado e tudo continua lá; o resumo tem de dizer
 * as duas coisas.
 */
async function lerEstado(
  orgId: string,
  ruleIds: string[],
  criadasAgora: { regras: number; execucoes: number },
): Promise<EstadoDaDemonstracao> {
  const [regras, ligadas, execucoes] = await Promise.all([
    contar(
      admin.from("automation_rules").select("id", { count: "exact", head: true }).eq("organization_id", orgId).in("id", ruleIds),
      "regras",
    ),
    contar(
      admin
        .from("automation_rules")
        .select("id", { count: "exact", head: true })
        .eq("organization_id", orgId)
        .in("id", ruleIds)
        .eq("is_active", true),
      "regras ligadas",
    ),
    contar(
      admin.from("automation_rule_runs").select("id", { count: "exact", head: true }).eq("organization_id", orgId).in("rule_id", ruleIds),
      "execuções",
    ),
  ]);

  return {
    regras: { existem: regras, ligadas, criadasAgora: criadasAgora.regras },
    execucoes: { existem: execucoes, criadasAgora: criadasAgora.execucoes },
  };
}

async function main(): Promise<void> {
  if (!fs.existsSync(CREDS_PATH)) {
    throw new Error(
      `${CREDS_PATH} não existe — rode scripts/seed-e2e-credentials.ts (e seed-crm-vivo.ts) antes.`,
    );
  }
  const creds = JSON.parse(fs.readFileSync(CREDS_PATH, "utf8")) as Creds;
  const orgId = creds.org_id;
  const managerId = creds.users.manager?.id ?? creds.users.admin!.id;

  const pipelineId = creds.crm_vivo?.pipeline_id ?? null;
  const stageId = creds.crm_vivo?.stage_ids?.["primeiro_contato"] ?? null;
  if (!pipelineId) {
    console.warn(
      "[seed] sem crm_vivo em .e2e-creds.json — a regra de aniversário fica de fora " +
        "(rode scripts/seed-crm-vivo.ts antes para tê-la).",
    );
  }

  const { ids: ruleIds, criadas: regrasCriadas } = await semearAutomacoes(orgId, pipelineId, stageId, managerId);
  const runs = await semearHistorico(orgId, ruleIds, managerId);

  const estado = await lerEstado(orgId, [...ruleIds.values()], {
    regras: regrasCriadas,
    execucoes: runs,
  });
  console.info(textoDoResumo(estado));
}

main().catch((err) => {
  console.error("❌ Seed de automações falhou:", err);
  process.exit(1);
});
