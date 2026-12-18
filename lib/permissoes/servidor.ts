/**
 * A permissão no servidor. A RLS já recorta o que a SESSÃO lê; aqui fica o que a RLS não alcança: módulo fechado,
 * excluir/exportar e as perguntas sobre OUTRA pessoa (roteador, avisos, transferência), feitas com a chave de serviço.
 */
import { cache } from "react";
import type { NextResponse } from "next/server";

import { fail, type ApiError } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { ROLE_RANK, type AuthUser, type Role } from "@/lib/auth/types";
import { traduzir } from "@/lib/i18n/dicionario";
import type { Acao, PermissaoEfetiva } from "@/lib/permissoes/efetiva";
import { MODULO_DO_RESOURCE, moduloFechado } from "@/lib/permissoes/modulos";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/** A permissão da sessão nesta organização (`null` = não é membro). Uma leitura por requisição. */
export const minhaPermissao = cache(async (orgId: string): Promise<PermissaoEfetiva | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_minha_permissao", { p_org: orgId });
  if (error) throw new Error(`permissoes_indisponiveis: ${error.message}`);
  return (data as PermissaoEfetiva | null) ?? null;
});

export async function recusaDoRecorte(
  orgId: string,
  o: { min: Role; resource?: string; acao?: Acao; user: AuthUser; requestId?: string },
): Promise<NextResponse<ApiError> | null> {
  const recurso = o.resource ? MODULO_DO_RESOURCE[o.resource] : null;
  // `resource` fora do mapa: quem tem recorte é recusado (falha fechada); o teste de classificação o aponta antes.
  const desconhecido = o.resource !== undefined && !(o.resource in MODULO_DO_RESOURCE);
  if (!recurso && !desconhecido) return null;
  const p = await minhaPermissao(orgId);
  if (!p) return null; // papel já conferido acima; sem membership (suporte) não há recorte
  let fechado = desconhecido && p.recorte;
  if (recurso) {
    const regra = p.recursos[recurso];
    fechado = moduloFechado(recurso, regra.visibilidade, ROLE_RANK[o.min], ROLE_RANK.manager);
    if (!fechado && (!o.acao || regra[o.acao])) return null;
  } else if (!fechado) return null;
  void audit({
    action: "authz.denied",
    actorUserId: o.user.id,
    organizationId: orgId,
    resourceType: o.resource ?? null,
    requestId: o.requestId,
    metadata: { reason: fechado ? "modulo_sem_acesso" : `sem_permissao_${o.acao}`, recurso },
  });
  return fail(
    "forbidden_permission",
    traduzir(fechado ? "Você não tem acesso a esta área." : "Você não tem permissão para esta ação.", o.user.idioma),
    403,
    { requestId: o.requestId },
  );
}

/** Painel calculado com a chave de serviço não sabe recortar: só para quem vê o todo. */
export async function exigirVisaoTotal(orgId: string, user: AuthUser, requestId?: string) {
  const p = await minhaPermissao(orgId);
  if (!p?.recorte) return null;
  if (p.recursos.relatorios.visibilidade === "todos" && alcancaTudo(p)) return null;
  return fail("forbidden_permission", traduzir("Este painel mostra a empresa inteira e não está no seu acesso.", user.idioma), 403, { requestId });
}

/**
 * Automação roda com a chave de serviço sobre a organização inteira (e pode mandar dado a um webhook): criar ou
 * alterar uma é alcançar tudo. Quem tem acesso limitado a conversas, negócios, contatos, canais ou funis não o faz.
 */
export async function exigirAlcanceParaAutomacao(orgId: string, user: AuthUser, requestId?: string) {
  const p = await minhaPermissao(orgId);
  if (!p?.recorte || alcancaTudo(p)) return null;
  return fail(
    "forbidden_permission",
    traduzir("Automações valem para a empresa inteira. Com o seu acesso limitado, peça a um administrador.", user.idioma),
    403,
    { requestId },
  );
}

function alcancaTudo(p: PermissaoEfetiva): boolean {
  const r = p.recursos;
  return r.conversas.visibilidade === "todos" && r.negocios.visibilidade === "todos" &&
    r.contatos.visibilidade === "todos" && p.canais.length === 0 && p.funis.length === 0;
}

/** Canal fora da lista da sessão. */
export async function canalForaDoMeuAlcance(orgId: string, canalId: string): Promise<boolean> {
  const p = await minhaPermissao(orgId);
  return !!p?.recorte && p.canais.length > 0 && !p.canais.includes(canalId);
}

// ── Perguntas sobre outra pessoa (chave de serviço; org sempre de fonte confiável) ──

export async function usuarioAtendeCanal(orgId: string, userId: string, canalId: string): Promise<boolean> {
  const { data, error } = await createAdminClient().rpc("fn_usuario_atende_canal", {
    p_org: orgId, p_user: userId, p_canal: canalId,
  });
  if (error) throw error;
  return data === true;
}

export async function usuarioUsaFunil(orgId: string, userId: string, funilId: string): Promise<boolean> {
  const { data, error } = await createAdminClient().rpc("fn_usuario_usa_funil", {
    p_org: orgId, p_user: userId, p_funil: funilId,
  });
  if (error) throw error;
  return data === true;
}

/** Quem atende por este canal. Sem recorte na organização, todos os membros ativos. */
export async function usuariosQueAtendem(orgId: string, canalId: string): Promise<Set<string>> {
  const { data, error } = await createAdminClient().rpc("fn_usuarios_que_atendem", { p_org: orgId, p_canal: canalId });
  if (error) throw error;
  return new Set((data as string[] | null) ?? []);
}

/** Quem alcança a conversa pelo recorte (o papel e o visibility_mode seguem com quem já os aplicava). */
export async function usuariosQueAlcancamConversa(orgId: string, conversaId: string): Promise<Set<string>> {
  const { data, error } = await createAdminClient().rpc("fn_usuarios_que_alcancam_conversa", {
    p_org: orgId, p_conversa: conversaId,
  });
  if (error) throw error;
  return new Set((data as string[] | null) ?? []);
}

/**
 * Rota que lê com a chave de serviço confere antes, pela SESSÃO, que a pessoa enxerga o item. 404 e não 403: item
 * fora do alcance responde como item que não existe. Sem recorte na organização, não custa consulta.
 */
export async function foraDoMeuAlcance(
  tabela: "contacts" | "conversations" | "crm_leads" | "crm_proposals",
  id: string,
  orgId: string,
  requestId?: string,
): Promise<NextResponse<ApiError> | null> {
  if (!(await minhaPermissao(orgId))?.recorte) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.from(tabela).select("id").eq("organization_id", orgId).eq("id", id).maybeSingle();
  if (error) throw error;
  return data ? null : fail("not_found", "Não encontrado.", 404, { requestId });
}
