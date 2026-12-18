/** 0755 — ganhos do contato: o gatilho mantém valor gasto, ticket médio e último ganho a partir dos leads `won`. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { lastLine, sql } from "./gov-helpers";

const ORG1 = "eeeeeeee-7500-4000-8000-000000000001";
const ORG2 = "eeeeeeee-7500-4000-8000-000000000002";
const PIPE = "eeeeeeee-7510-4000-8000-000000000001";
const ETAPA = "eeeeeeee-7520-4000-8000-000000000001";
const C1 = "eeeeeeee-7530-4000-8000-000000000001";
const C2 = "eeeeeeee-7530-4000-8000-000000000002";
const OUTRA = "eeeeeeee-7530-4000-8000-000000000003";

const ganhos = (id: string) =>
  lastLine(sql(`select won_total_cents||'|'||won_priced_count||'|'||coalesce(won_avg_cents::text,'NULL')||'|'||(last_won_at is not null) from public.contacts where id='${id}';`));

describe("ganhos do contato (0755)", () => {
  beforeAll(() => {
    sql(`
      insert into public.organizations (id, slug, legal_name, display_name) values
        ('${ORG1}','ganhos-1','G1','G1'),('${ORG2}','ganhos-2','G2','G2') on conflict (id) do nothing;
      insert into public.crm_pipelines (id, organization_id, name, slug) values ('${PIPE}','${ORG1}','Funil','ganhos-funil') on conflict (id) do nothing;
      insert into public.crm_stages (id, organization_id, pipeline_id, name, slug, position) values ('${ETAPA}','${ORG1}','${PIPE}','Nova','nova',1) on conflict (id) do nothing;
      insert into public.contacts (id, organization_id, display_name) values
        ('${C1}','${ORG1}','c1'),('${C2}','${ORG1}','c2'),('${OUTRA}','${ORG2}','outra') on conflict (id) do nothing;
    `);
  });
  afterAll(() => {
    sql(`delete from public.crm_leads where organization_id = '${ORG1}';
         delete from public.contacts where organization_id in ('${ORG1}','${ORG2}');
         delete from public.crm_stages where organization_id = '${ORG1}';
         delete from public.crm_pipelines where organization_id = '${ORG1}';
         delete from public.organizations where id in ('${ORG1}','${ORG2}');`);
  });

  const lead = (contato: string, valor: string, status: string) =>
    sql(`insert into public.crm_leads (organization_id, pipeline_id, stage_id, contact_id, title, status, value_cents, closed_at)
         values ('${ORG1}','${PIPE}','${ETAPA}','${contato}','l','${status}', ${valor}, ${status === "open" ? "null" : "now()"});`);

  it("contato sem ganho tem zero e ticket nulo", () => {
    expect(ganhos(C1)).toBe("0|0|NULL|false");
  });

  it("soma os ganhos, calcula a média e ignora lead aberto e perdido", () => {
    lead(C1, "10000", "won");
    lead(C1, "30000", "won");
    lead(C1, "99999", "open");
    sql(`insert into public.crm_leads (organization_id, pipeline_id, stage_id, contact_id, title, status, value_cents, closed_at, lost_reason)
         values ('${ORG1}','${PIPE}','${ETAPA}','${C1}','perdido','lost', 55555, now(), 'price');`);
    expect(ganhos(C1)).toBe("40000|2|20000|true");
  });

  it("ganho sem valor conta como ganho (último ganho) mas não entra na média", () => {
    lead(C2, "null", "won");
    expect(ganhos(C2)).toBe("0|0|NULL|true");
  });

  it("virar ganho depois e trocar de contato recalculam os DOIS lados", () => {
    sql(`update public.crm_leads set contact_id='${C2}' where contact_id='${C1}' and value_cents=30000;`);
    expect(ganhos(C1)).toBe("10000|1|10000|true");
    expect(ganhos(C2)).toBe("30000|1|30000|true");
  });

  it("apagar o lead ganho zera o contato", () => {
    sql(`delete from public.crm_leads where contact_id='${C1}';`);
    expect(ganhos(C1)).toBe("0|0|NULL|false");
  });

  it("não vaza entre organizações: contato de ORG2 segue zerado", () => {
    expect(ganhos(OUTRA)).toBe("0|0|NULL|false");
  });

  it("as funções do gatilho não são alcançáveis pela REST", () => {
    for (const fn of ["fn_recalcular_ganhos_do_contato(uuid)", "fn_lead_atualiza_ganhos_do_contato()"]) {
      expect(
        lastLine(sql(`select has_function_privilege('anon','public.${fn}','execute') or has_function_privilege('authenticated','public.${fn}','execute');`)),
      ).toBe("f");
    }
  });
});
