/**
 * O `resource` de `requireRole` → o módulo das permissões. `null` = a rota não pertence a módulo recortável (é da
 * pessoa, da organização ou de integração). Toda string usada como `resource` precisa estar aqui:
 * `tests/unit/permissoes-modulos-classificados.test.ts` reprova a que faltar.
 */
import type { Recurso } from "@/lib/permissoes/efetiva";

export const MODULO_DO_RESOURCE: Record<string, Recurso | null> = {
  conversations: "conversas", conversation_notes: "conversas", conversation_media: "conversas", messages: "conversas",
  scheduled_messages: "conversas", passagens_de_atendimento: "conversas", voice_calls: "conversas",
  org_voice_calls: "conversas", agent_cases: "conversas", agent_inbox_items: null,

  crm_leads: "negocios", crm_lead_products: "negocios", crm_proposals: "negocios", crm_tasks: "negocios",
  pipelines: "negocios", crm_pipelines: "negocios", crm_stages: "negocios", pipeline_stages: "negocios",
  pipeline_forecast: "negocios", leads_at_risk: "negocios", lead_captures: "negocios", task_plans: "negocios",

  contacts: "contatos", contact: "contatos", companies: "contatos", company_people: "contatos", people: "contatos",
  imports: "contatos", prospecting: "contatos",

  ai_agents: "agentes", ai_skills: "agentes", ai_routers: "agentes", ai_knowledge: "agentes", ai_maps: "agentes",
  service_scripts: "agentes", org_memory: "agentes", ai_style_adjustments: "agentes", ai_guardrail_layers: "agentes",
  jev_router_decisions: "agentes", flywheel_proposals: "agentes", ai_evolution: "agentes", ai_runs: "agentes",
  pipeline_agent_mapping: "agentes", ai_budget: "agentes",

  automation_rules: "automacoes", automation_retornos: "automacoes", automation_http_connections: "automacoes",
  followup_flows: "automacoes", followup_enrollments: "automacoes", followup_queue: "automacoes",
  followup_promises: "automacoes", webhook_sources: "automacoes",

  metrics: "relatorios", reports: "relatorios", ai_usage: "relatorios", ai_operator_metrics: "relatorios",
  ads_insights: "relatorios",

  settings_routing: "configuracoes", settings_tags: "configuracoes", settings_sons: "configuracoes",
  custom_field_definitions: "configuracoes", channel_sessions: "configuracoes", channel_schedules: "configuracoes",
  channel_session_groups: "configuracoes", channel_templates: "configuracoes", channels_templates: "configuracoes",
  channels_official: "configuracoes", channels_official_webhook: "configuracoes", channels_partner: "configuracoes",
  channels_graph_partner: "configuracoes", channels_graph_partner_templates: "configuracoes",
  message_templates: "configuracoes", message_signature: "configuracoes", catalog_products: "configuracoes",
  proposal_templates: "configuracoes", config_aviso_de_caso: "configuracoes", phone_numbers: "configuracoes",
  voip_trunk_settings: "configuracoes", social_connections: "configuracoes", external_db_connections: "configuracoes",
  calendar_event_types: "configuracoes", campaign_settings: "configuracoes",

  // Da pessoa, da organização, de integração ou fora da v1 (agenda, campanhas).
  agenda: null, calendar_connections: null, attendant_availability: null, presence_sessions: null,
  push_subscriptions: null, interface: null, team: null, user_organizations: null, organizations: null,
  cobranca_assinaturas: null, api_tokens: null, audit: null, lgpd_requests: null, otis_conversa: null,
  otis_proposta: null, otis_recarga: null, system_instalacao: null, system_relogio_tick: null,
  campaigns: null, campaign_templates: null, campaign_suppressions: null, ad_platform_connections: null,
  ad_conversion_dispatches: null, departments: null,
};

/** Agentes, automações e configurações não têm dono: `nenhum` fecha a configuração (gerente+), não o nome na conversa. */
const SO_CONFIGURACAO: readonly Recurso[] = ["agentes", "automacoes", "configuracoes"];

export function moduloFechado(recurso: Recurso, visibilidade: string, rankMinimoDaRota: number, rankGerente: number) {
  if (visibilidade !== "nenhum") return false;
  return !SO_CONFIGURACAO.includes(recurso) || rankMinimoDaRota >= rankGerente;
}

/**
 * As telas de cada módulo, por prefixo — para o menu esconder e a página recusar quando a visibilidade é `nenhum`.
 * Apresentação: quem barra o dado é a RLS e `recusaDoRecorte`. Central, agenda, conexões e equipe não são módulo.
 */
const TELAS_DO_MODULO: Record<Recurso, readonly string[]> = {
  conversas: ["/app/inbox", "/app/calls"],
  negocios: ["/app/kanban", "/app/crm", "/app/leads", "/app/pipelines", "/app/proposals", "/app/tasks", "/app/ai/proposals", "/app/settings/tenant/pipelines", "/app/settings/tenant/proposals"],
  contatos: ["/app/contacts", "/app/companies", "/app/people", "/app/imports", "/app/prospecting"],
  agentes: ["/app/ai/agents", "/app/ai/atendimento", "/app/ai/routers", "/app/ai/knowledge", "/app/ai/memory", "/app/ai/skills", "/app/ai/runs", "/app/ai/evolution"],
  automacoes: ["/app/automations", "/app/ai/followups", "/app/webhooks", "/app/settings/automacoes"],
  relatorios: ["/app/dashboard", "/app/metrics", "/app/activities", "/app/analise", "/app/ai/usage"],
  configuracoes: ["/app/settings"],
};
/** Do que é da pessoa ninguém fica de fora. */
const TELAS_PESSOAIS = ["/app/settings/profile", "/app/settings/security", "/app/settings/notifications"];

const dentro = (path: string, prefixo: string) => path === prefixo || path.startsWith(`${prefixo}/`);

export function telaFechada(path: string, fechados: readonly string[] | undefined): boolean {
  if (!fechados?.length || TELAS_PESSOAIS.some((p) => dentro(path, p))) return false;
  return fechados.some((r) => TELAS_DO_MODULO[r as Recurso]?.some((p) => dentro(path, p)));
}
