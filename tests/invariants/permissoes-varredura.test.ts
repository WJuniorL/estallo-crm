import { describe, expect, it } from "vitest";

import { sql } from "./gov-helpers";

/**
 * Toda tabela que a sessão lê e que aponta para conversa, negócio, contato, funil ou canal segue o recorte de
 * permissões (spec 23). Tabela criada depois da 0751 nasce SEM a policy: a migration dela tem de chamar
 * `fn_aplicar_recorte_de_permissoes()` no fim. As exceções levam o motivo.
 */
const EXCECOES: Record<string, string> = {
  conversations: "raiz, policy própria",
  crm_leads: "raiz, policy própria",
  contacts: "raiz, policy própria",
  channel_sessions: "raiz, policy própria",
  crm_pipelines: "raiz, policy própria",
  messages: "SELECT já segue a conversa (messages_select); escrita com policy própria",
  crm_tasks: "policy própria: a tarefa atribuída à pessoa aparece mesmo fora do alcance do negócio",
  calendar_appointments: "agenda fora da v1 (regra própria de colegas)",
  lgpd_requests: "pedido do titular, só administrador",
};

describe("recorte de permissões alcança toda tabela derivada", () => {
  it("nenhuma tabela legível com ponteiro de escopo fica sem a policy", () => {
    const faltam = sql(`
      select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind in ('r','p') and c.relrowsecurity
         and has_any_column_privilege('authenticated', c.oid, 'select')
         and exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'organization_id' and not a.attisdropped)
         and exists (select 1 from pg_attribute a where a.attrelid = c.oid and not a.attisdropped and a.atttypid = 'uuid'::regtype
                      and a.attname in ('conversation_id','lead_id','contact_id','pipeline_id','channel_session_id'))
         and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname
                          and p.policyname like 'recorte_permissoes%')
       order by 1;`)
      .split("\n")
      .filter(Boolean)
      .filter((t) => !(t in EXCECOES));
    expect(faltam).toEqual([]);
  });

  it("filho cujo pai tem recorte também o tem, por qualquer nome de coluna", () => {
    // Pai com recorte, filho sem: o filho vaza o que o pai esconde (ex.: eventos de um caso, itens de uma proposta).
    const FILHOS_FORA: Record<string, string> = {
      ai_agents: "ponteiro para a versão publicada; o nome do agente é visível de propósito",
      flywheel_distiller_proposals: "proposta sobre a versão do agente, módulo agentes, gerente+",
      calendar_appointments: EXCECOES.calendar_appointments!,
      calendar_event_types: "configuração da agenda, sem dado de cliente",
      channel_routing_responsibles: "configuração do roteamento por canal (gerente+)",
      webhook_sources: "configuração de captação (gerente+), sem dado de cliente",
      lgpd_requests: EXCECOES.lgpd_requests!,
    };
    const faltam = sql(`
      select distinct c.relname from pg_constraint k
        join pg_class c on c.oid = k.conrelid join pg_namespace n on n.oid = c.relnamespace
        join pg_class pai on pai.oid = k.confrelid
       where k.contype = 'f' and n.nspname = 'public' and c.relrowsecurity and c.oid <> pai.oid
         and has_any_column_privilege('authenticated', c.oid, 'select')
         and exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'organization_id' and not a.attisdropped)
         and exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = pai.relname and p.policyname = 'recorte_permissoes')
         and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname
                          and p.policyname like 'recorte_permissoes%')
       order by 1;`)
      .split("\n")
      .filter(Boolean)
      .filter((t) => !(t in FILHOS_FORA));
    expect(faltam).toEqual([]);
  });

  it("as raízes têm a policy restritiva", () => {
    const raizes = sql(`select distinct tablename from pg_policies where policyname = 'recorte_permissoes'
      and permissive = 'RESTRICTIVE' and tablename in ('conversations','crm_leads','contacts','channel_sessions','crm_pipelines') order by 1;`);
    expect(raizes.split("\n")).toEqual(["channel_sessions", "contacts", "conversations", "crm_leads", "crm_pipelines"]);
  });
});
