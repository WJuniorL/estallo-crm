/** Peças comuns das rotas de departamentos e permissões (spec 23). */
import type { SupabaseClient } from "@supabase/supabase-js";

import { logger } from "@/lib/logger";
import type { Permissoes } from "@/lib/permissoes/efetiva";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Canal e funil NOVOS na lista precisam ser da organização. Os que já estavam salvos passam mesmo apagados: um id
 * apagado fica sem efeito, e tirá-lo esvaziaria a lista, que quer dizer "todos".
 */
export async function idsForaDaOrganizacao(
  db: SupabaseClient,
  orgId: string,
  novo: Permissoes | null,
  anterior: Permissoes | null,
): Promise<string | null> {
  for (const [lista, tabela] of [["canais", "channel_sessions"], ["funis", "crm_pipelines"]] as const) {
    const ja = new Set(anterior?.[lista] ?? []);
    const pedir = (novo?.[lista] ?? []).filter((id) => !ja.has(id));
    if (pedir.length === 0) continue;
    const { data, error } = await db.from(tabela).select("id").eq("organization_id", orgId).in("id", pedir);
    if (error) throw error;
    if ((data ?? []).length !== new Set(pedir).size) return lista;
  }
  return null;
}

/**
 * Depois de mudar a permissão de alguém: o que ficou atribuído a essa pessoa e ela não enxerga mais. A atribuição
 * fica (spec 23, decisão 4) e o administrador recebe um aviso na Central para reatribuir ou ajustar.
 */
export async function avisarItensForaDoAlcance(
  orgId: string,
  userIds: readonly string[],
): Promise<Array<{ user_id: string; conversas: number; negocios: number }>> {
  const admin = createAdminClient();
  const fora: Array<{ user_id: string; conversas: number; negocios: number }> = [];
  for (const user_id of userIds) {
    // A permissão já foi salva: falha aqui só perde o aviso, nunca a resposta.
    const { data, error } = await admin.rpc("fn_itens_fora_do_alcance", { p_org: orgId, p_user: user_id });
    if (error) {
      logger.warn("permissoes_itens_fora_ilegiveis", { detail: error.message });
      continue;
    }
    const linha = (data as Array<{ conversas: number; negocios: number }> | null)?.[0];
    if (!linha || linha.conversas + linha.negocios === 0) continue;
    fora.push({ user_id, ...linha });
    const { data: u } = await admin.auth.admin.getUserById(user_id);
    const nome = (u?.user?.user_metadata?.full_name as string | undefined) ?? u?.user?.email ?? "Uma pessoa da equipe";
    const title = `${nome} tem itens que não enxerga mais`;
    const body =
      `${linha.conversas} conversa(s) e ${linha.negocios} negócio(s) continuam com ${nome}, ` +
      "mas a permissão nova não os mostra. Reatribua-os ou ajuste a permissão em Equipe.";
    // Um aviso aberto por pessoa: salvar de novo atualiza a contagem em vez de repetir o aviso.
    const { data: aberto } = await admin.from("agent_inbox_items").select("id")
      .eq("organization_id", orgId).eq("kind", "other").eq("title", title).neq("status", "resolved")
      .limit(1).maybeSingle();
    const { error: avisoErr } = aberto
      ? await admin.from("agent_inbox_items").update({ body }).eq("organization_id", orgId).eq("id", aberto.id)
      : await admin.from("agent_inbox_items").insert({ organization_id: orgId, kind: "other", severity: "warn", title, body });
    if (avisoErr) logger.warn("permissoes_aviso_falhou", { detail: avisoErr.message });
  }
  return fora;
}
