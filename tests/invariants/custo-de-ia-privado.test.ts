import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vitest";

import { sql } from "./psql-transporte";

const migration = readFileSync("supabase/migrations/20261211180000_0737_custo_de_ia_privado.sql", "utf8");
const privadas = {
  llm_calls: ["cost_cents"],
  ai_agent_runs: ["cost_cents"],
  ai_invocations: ["cost_cents"],
  ai_agent_versions: ["cost_budget_cents"],
  ai_budgets: ["monthly_limit_cents", "current_month_consumed_cents"],
  ai_models: ["input_price_per_million_cents", "output_price_per_million_cents"],
  ai_pricing: ["prompt_cents_per_million_tokens", "completion_cents_per_million_tokens", "embedding_cents_per_million_tokens"],
  jev_router_decisions: ["custo_jev_cents", "custo_tradicional_cents", "custo_incompleto"],
  cobranca_planos: ["teto_ia_usd_cents"],
};

describe("a organização acompanha coins e a plataforma acompanha dinheiro", () => {
  it("a permissão efetiva de leitura de cada coluna exclui quem usa a API pública", () => {
    const colunas = Object.entries(privadas).flatMap(([tabela, campos]) =>
      campos.map((campo) => `('${tabela}', '${campo}')`),
    );
    expect(sql(`select tabela || '.' || campo from (values ${colunas.join(",")}) as c(tabela,campo)
      where has_column_privilege('anon', 'public.' || tabela, campo, 'select')
         or has_column_privilege('authenticated', 'public.' || tabela, campo, 'select')
         or not has_column_privilege('service_role', 'public.' || tabela, campo, 'select');`)).toBe("");
  });

  it("simula a atualização com orçamento legado, histórico de avisos e coins", () => {
    const org = randomUUID();
    const user = randomUUID();
    const saida = sql(`
      begin;
      insert into auth.users (id, email) values ('${user}', '${user}@invariant.test');
      insert into public.organizations (id, slug, legal_name, display_name, settings) values
        ('${org}', 'custo-${org}', 'Empresa', 'Empresa', '{"llm":{"monthly_budget_cents":1234,"outro":true}}');
      insert into public.user_organizations (user_id, organization_id, role, accepted_at)
        values ('${user}', '${org}', 'admin', now());
      insert into public.llm_calls (organization_id, purpose, provider, model, cost_cents, coins)
        values ('${org}', 'classify', 'openai', 'm', 91, 7);
      insert into public.agent_inbox_items (organization_id, kind, severity, title, body)
        values ('${org}', 'budget_exceeded', 'critical', 'Aviso de limite', 'US$ 1,23 de US$ 4,56 (27%).');
      insert into public.api_audit_log (organization_id, action, resource_type, metadata)
        values ('${org}', 'ai_agent.run_completed', 'ai_agent_run', '{"cost_cents":91}');
      insert into public.metrics (organization_id,name,value)
        values ('${org}', 'run_cost_cents', 91);
      ${migration}
      ${migration}
      set local role authenticated;
      select set_config('request.jwt.claims', '{"sub":"${user}","role":"authenticated"}', true);
      select coins from public.llm_calls where organization_id = '${org}';
      select settings #>> '{llm,outro}', settings #> '{llm,monthly_budget_cents}' is null
        from public.organizations where id = '${org}';
      select body from public.agent_inbox_items where organization_id = '${org}' and title = 'Aviso de limite';
      select count(*) from public.metrics where organization_id = '${org}' and name = 'run_cost_cents';
      select count(*) from public.api_audit_log where organization_id = '${org}' and metadata ? 'cost_cents';
      reset role;
      select cost_cents from public.llm_calls where organization_id = '${org}';
      rollback;
    `);
    expect(saida.split("\n").slice(-8)).toEqual([
      "7.0000", "true|t", "— de — (27%).", "0", "0", "RESET", expect.stringMatching(/^91(?:\.0+)?$/), "ROLLBACK",
    ]);
  });
});
