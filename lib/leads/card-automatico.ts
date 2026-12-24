import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * O INTERRUPTOR DO CARD AUTOMÁTICO, por número.
 *
 * Ligado (o padrão, chave ausente): a primeira mensagem de um contato já abre o
 * card no funil de entrada. Desligado: a conversa aparece no Atendimento e o
 * card só nasce quando a IA ou alguém da equipe o cria, ao ver interesse real.
 *
 * Mora em `channel_sessions.metadata`, como as outras opções por conexão
 * (`lib/channels/acervo-do-historico.ts`). Quem consulta é
 * `garantirLeadDaConversa`, o único lugar por onde o nascimento automático passa.
 */
export const CARD_NO_PRIMEIRO_CONTATO = "criar_card_no_primeiro_contato";

/** `false` só com `false` explícito: quem nunca mexeu continua criando. */
export function lerCardAutomatico(metadata: unknown): boolean {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return true;
  return (metadata as Record<string, unknown>)[CARD_NO_PRIMEIRO_CONTATO] !== false;
}

/**
 * O número desta conversa cria card sozinho? Falha de leitura responde que sim:
 * um card a mais se fecha; uma pessoa fora do funil ninguém cobra.
 */
export async function conversaCriaCardSozinha(
  db: SupabaseClient,
  organizationId: string,
  conversationId: string,
): Promise<boolean> {
  const { data: conversa } = await db
    .from("conversations")
    .select("channel_session_id")
    .eq("organization_id", organizationId)
    .eq("id", conversationId)
    .maybeSingle();
  if (!conversa?.channel_session_id) return true;
  const { data: canal } = await db
    .from("channel_sessions")
    .select("metadata")
    .eq("organization_id", organizationId)
    .eq("id", conversa.channel_session_id)
    .maybeSingle();
  return lerCardAutomatico(canal?.metadata);
}

/** Lê, troca uma chave e grava. `null` = número inexistente ou arquivado. */
export async function salvarCardAutomatico(
  db: SupabaseClient,
  organizationId: string,
  canalId: string,
  ligado: boolean,
): Promise<boolean | null> {
  const { data, error } = await db
    .from("channel_sessions")
    .select("metadata")
    .eq("organization_id", organizationId)
    .eq("id", canalId)
    .is("archived_at", null)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const { error: erroAoGravar } = await db
    .from("channel_sessions")
    .update({
      metadata: {
        ...((data.metadata ?? {}) as Record<string, unknown>),
        [CARD_NO_PRIMEIRO_CONTATO]: ligado,
      },
    })
    .eq("organization_id", organizationId)
    .eq("id", canalId);
  if (erroAoGravar) throw new Error(erroAoGravar.message);
  return ligado;
}
