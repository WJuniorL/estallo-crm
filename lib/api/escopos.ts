/**
 * Os escopos que uma chave criada pela empresa pode levar. FONTE ÚNICA: o schema recusa o que não
 * está aqui, a tela só oferece o que está aqui, e a documentação lista o que está aqui.
 * `lib/api/catalogo-da-api.test.ts` reprova escopo sem rota que o cobre, e rota fora do catálogo.
 *
 * As chaves de execução dos agentes (`actor:ai_agent`, `agent_run:*`) e as de provisionamento
 * (`integration:*`) nascem no servidor e não passam por este caminho.
 */
export const ESCOPOS_DE_PERMISSAO = [
  "contacts:read",
  "leads:write",
  "messages:write",
  "messages:on_behalf",
  "mcp:read",
  "mcp:write",
  "config:read",
  "config:write",
] as const;
export type EscopoDePermissao = (typeof ESCOPOS_DE_PERMISSAO)[number];

/** O nível viaja junto dos escopos; sem nenhum, vale atendente (`lib/mcp/auth.ts`). */
export const ESCOPOS_DE_NIVEL = [
  "role:viewer",
  "role:agent",
  "role:ai_operator",
  "role:manager",
  "role:admin",
] as const;

export const ESCOPOS_ACEITOS = [...ESCOPOS_DE_PERMISSAO, ...ESCOPOS_DE_NIVEL] as const;

/** Página pública da documentação. A tela de tokens aponta para cá. */
export const ENDERECO_DA_DOCUMENTACAO = "/developer/documentation";
