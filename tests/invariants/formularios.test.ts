import { beforeAll, describe, expect, it } from "vitest";

import { recusaDaOrigemDoGatilho } from "@/lib/automation/origem-do-gatilho";
import type { SupabaseClient } from "@supabase/supabase-js";

import {
  countAs, GOV_AGENT_A, GOV_CONTACT_1, GOV_LEAD, GOV_MANAGER, GOV_ORG, GOV_PIPELINE, GOV_STAGE, lastLine, seedGov, sql,
  writeCountAs,
} from "./gov-helpers";
import { motivoDoErro } from "./psql-transporte";

/** Formulários (migration 0763): isolamento, destino opcional, contagem dos envios e evento só do servidor. */

const ORG_B = "fafafafa-0000-4000-8000-000000000001";
const GERENTE_B = "fafafafa-1111-4000-8000-000000000001";
const FORM_A = "fafafafa-5555-4000-8000-000000000001";
const FORM_B = "fafafafa-5555-4000-8000-000000000002";
const WEBHOOK_A = "fafafafa-5555-4000-8000-000000000003";

function erroDe(script: string): string {
  try {
    sql(script);
    return "";
  } catch (err) {
    return motivoDoErro(err);
  }
}

const comoUsuario = (id: string, consulta: string) =>
  sql(`begin; set local role authenticated;
       select set_config('request.jwt.claims', '{"sub":"${id}"}', true) is not null;
       ${consulta}; rollback;`);

beforeAll(() => {
  seedGov();
  sql(`
    insert into auth.users (id, email) values ('${GERENTE_B}', 'forms-b@invariant.test') on conflict do nothing;
    insert into public.organizations (id, slug, legal_name, display_name)
      values ('${ORG_B}', 'inv-forms-b', 'Inv Forms B', 'Inv Forms B') on conflict do nothing;
    insert into public.user_organizations (user_id, organization_id, role, accepted_at)
      values ('${GERENTE_B}', '${ORG_B}', 'manager', now()) on conflict do nothing;
    insert into public.webhook_sources (id, organization_id, name, path_token, kind) values
      ('${FORM_A}', '${GOV_ORG}', 'Form A', 'tok-${FORM_A}', 'form'),
      ('${FORM_B}', '${ORG_B}', 'Form B', 'tok-${FORM_B}', 'form') on conflict do nothing;
    insert into public.webhook_sources (id, organization_id, name, path_token, default_pipeline_id, default_stage_id)
      values ('${WEBHOOK_A}', '${GOV_ORG}', 'Webhook A', 'tok-${WEBHOOK_A}', '${GOV_PIPELINE}', '${GOV_STAGE}') on conflict do nothing;
    delete from public.webhook_lead_captures where webhook_source_id in ('${FORM_A}','${FORM_B}','${WEBHOOK_A}');
    insert into public.webhook_lead_captures (organization_id, webhook_source_id, source_name, source_kind, outcome, lead_id, utm) values
      ('${GOV_ORG}', '${FORM_A}', 'Form A', 'form', 'criado', '${GOV_LEAD}', '{"utm_campaign":"natal"}'),
      ('${GOV_ORG}', '${FORM_A}', 'Form A', 'form', 'atualizado', '${GOV_LEAD}', '{"utm_campaign":"natal"}'),
      ('${GOV_ORG}', '${FORM_A}', 'Form A', 'form', 'contato', null, '{"utm_campaign":"verao"}'),
      ('${GOV_ORG}', '${FORM_A}', 'Form A', 'form', 'recusado', null, '{}'),
      ('${GOV_ORG}', '${WEBHOOK_A}', 'Webhook A', 'lead_capture', 'criado', null, '{}'),
      ('${ORG_B}', '${FORM_B}', 'Form B', 'form', 'contato', null, '{}');
  `);
});

describe("formulário na tabela de fontes", () => {
  it("pode existir sem funil; webhook não, e funil sem etapa também não", () => {
    const insert = (kind: string, colunas = "", valores = "") =>
      `begin; insert into public.webhook_sources (organization_id, name, path_token, kind${colunas})
         values ('${GOV_ORG}', 'x', 'tok-' || gen_random_uuid(), '${kind}'${valores}); rollback;`;
    expect(erroDe(insert("form"))).toBe("");
    expect(erroDe(insert("lead_capture"))).toContain("webhook_sources_destino_check");
    expect(erroDe(insert("form", ", default_pipeline_id", `, '${GOV_PIPELINE}'`))).toContain("webhook_sources_destino_check");
    expect(erroDe(insert("outro", ", default_pipeline_id, default_stage_id", `, '${GOV_PIPELINE}', '${GOV_STAGE}'`))).toContain("webhook_sources_kind_check");
  });

  it("gerente de outra empresa não vê nem altera; atendente não altera", () => {
    expect(countAs(GOV_MANAGER, `select count(*) from public.webhook_sources where id = '${FORM_A}';`)).toBe(1);
    expect(countAs(GERENTE_B, `select count(*) from public.webhook_sources where id = '${FORM_A}';`)).toBe(0);
    const mudar = `update public.webhook_sources set name = 'invadido' where id = '${FORM_A}'`;
    expect(writeCountAs(GERENTE_B, mudar)).toBe(0);
    expect(writeCountAs(GOV_AGENT_A, mudar)).toBe(0);
  });
});

describe("fn_forms_resumo", () => {
  const resumo = (usuario: string, org: string) =>
    comoUsuario(usuario, `select coalesce(string_agg(form_id || '|' || envios || '|' || oportunidades || '|' || coalesce(campanha_top,'-'), ','), 'vazio') from public.fn_forms_resumo('${org}')`);

  it("conta os envios aceitos do formulário, sem o recusado e sem o webhook", () => {
    expect(resumo(GOV_MANAGER, GOV_ORG)).toContain(`${FORM_A}|3|1|natal`);
    expect(resumo(GOV_MANAGER, GOV_ORG)).not.toContain(WEBHOOK_A);
  });

  it("pedir o resumo de outra empresa volta vazio; anônimo não executa", () => {
    expect(resumo(GERENTE_B, GOV_ORG)).toContain("vazio");
    expect(sql(`select has_function_privilege('anon', 'public.fn_forms_resumo(uuid)', 'execute');`)).toContain("f");
  });
});

describe("form.submitted", () => {
  const emitir = (tipo: string) =>
    `select 'EMITIU:' || public.emit_event('${tipo}', 'contact', '${GOV_CONTACT_1}'::uuid, '{}'::jsonb, '{}'::jsonb, '${GOV_ORG}'::uuid)`;

  it("quem está logado não forja um envio (e consegue emitir outro tipo: controle)", () => {
    let erro = "";
    try {
      comoUsuario(GOV_MANAGER, emitir("form.submitted"));
    } catch (err) {
      erro = motivoDoErro(err);
    }
    expect(erro).toContain("reserved_message_received");
    expect(comoUsuario(GOV_MANAGER, emitir("contact.tag_added"))).toContain("EMITIU:");
  });

  it("o servidor emite, com a origem do atendimento que a mensagem automática exige", () => {
    const saida = sql(`begin; ${emitir("form.submitted")};
      select 'ORIGEM:' || (payload ? 'service_origin')::text from public.event_log
        where event_type = 'form.submitted' and entity_id = '${GOV_CONTACT_1}' order by created_at desc limit 1; rollback;`);
    expect(saida).toContain("ORIGEM:true");
  });
});

describe("automação recortada por formulário", () => {
  // O dublê só traduz os filtros da função para SQL: quem responde é o banco.
  const banco = {
    from: (tabela: string) => {
      const filtros: string[] = [];
      const q = {
        select: () => q,
        eq: (c: string, v: string) => (filtros.push(`${c} = '${v}'`), q),
        maybeSingle: async () => {
          const n = Number(lastLine(sql(`select count(*) from public.${tabela} where ${filtros.join(" and ")};`)));
          return { data: n ? { id: "x" } : null, error: null };
        },
      };
      return q;
    },
  } as unknown as SupabaseClient;

  it("aceita o da empresa; recusa o de outra e o webhook no lugar de formulário", async () => {
    expect(await recusaDaOrigemDoGatilho(banco, GOV_ORG, {})).toBeNull();
    expect(await recusaDaOrigemDoGatilho(banco, GOV_ORG, { form_id: FORM_A })).toBeNull();
    expect((await recusaDaOrigemDoGatilho(banco, GOV_ORG, { form_id: FORM_B }))?.mensagem).toMatch(/não existe mais/);
    expect((await recusaDaOrigemDoGatilho(banco, GOV_ORG, { form_id: WEBHOOK_A }))?.mensagem).toMatch(/não existe mais/);
    expect((await recusaDaOrigemDoGatilho(banco, GOV_ORG, { webhook_source_id: FORM_A }))?.mensagem).toMatch(/não pertence/);
  });
});
