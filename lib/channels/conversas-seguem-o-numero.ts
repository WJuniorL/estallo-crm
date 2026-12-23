/**
 * As conversas seguem o NÚMERO, não a instância.
 *
 * ─── O defeito ──────────────────────────────────────────────────────────────
 *
 * Quando um número cai e a pessoa, em vez de reconectar a mesma instância, cria
 * uma instância NOVA com o mesmo número, as conversas abertas continuam apontando
 * para a antiga (`conversations.channel_session_id` é "a conexão de envio atual").
 * O vendedor responde, o envio falha com um erro que nada diz — o número é o
 * mesmo, ele não tem como saber que é outra instância — e o suporte da Estallo
 * explica que é preciso trocar o canal da conversa à mão.
 *
 * Só atinge quem ainda não escreveu DEPOIS da reconexão: quando o cliente fala
 * no número novo, `fn_upsert_wa_conversation` já reaponta a conversa sozinha
 * (migration 0725). Daí não haver fusão a fazer: o índice único das conversas de
 * WhatsApp é por contato, não por canal (`uniq_conversations_1to1_whatsapp_per_contact`),
 * então mover a conversa de canal nunca colide com outra.
 *
 * ─── O que isto faz ─────────────────────────────────────────────────────────
 *
 * Quando a instância nova está em `WORKING` e o número que o transporte diz
 * atender é o de um canal que NÃO está funcionando (arquivado, ou fora de
 * `WORKING`), repassa as conversas 1:1 do canal velho para o novo.
 *
 *  - `messages` não é tocada: o histórico guarda o canal em que cada mensagem
 *    saiu (`messages.channel_session_id`), e é isso que mostra a troca na conversa.
 *    É também o que mantém o custo proporcional às conversas, não às mensagens.
 *  - Grupo fica de fora: ele depende dos grupos ligados ao canal
 *    (`channel_session_groups`), e mover só a conversa o deixaria sem transporte.
 *  - Canal velho em `WORKING` nunca é esvaziado: dois canais vivos no mesmo
 *    número não existem, e se aparecer um é o dado que está errado.
 *
 * ─── Por que em lotes ───────────────────────────────────────────────────────
 *
 * Cliente grande tem dezenas de milhares de conversas, e `conversations` está na
 * publicação do Realtime: um UPDATE único de 30 mil linhas seguraria os locks até
 * o fim e despejaria 30 mil eventos de uma vez em cada inbox aberto. Lotes pequenos
 * com pausa mantêm cada transação curta e a rajada achatada. O filtro é "ainda
 * aponta para o canal velho", então a rotina é idempotente: se o processo morrer no
 * meio, a próxima chamada continua de onde parou.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { audit } from "@/lib/audit";
import { CHANNEL_PROVIDER_WAHA } from "@/lib/channels/capabilities";

/** O PostgREST leva os ids na URL: 100 uuids ≈ 3,7 KB, bem abaixo do limite dos proxies. */
const TAMANHO_DO_LOTE = 100;
const PAUSA_ENTRE_LOTES_MS = 150;

/** Duas chamadas ao mesmo par ao mesmo tempo só repetiriam trabalho. */
const emAndamento = new Set<string>();

export interface CanalCandidato {
  id: string;
  status: string | null;
  archived_at: string | null;
}

/**
 * Quais canais "perderam" o número para o novo: arquivado, ou fora de `WORKING`.
 * Pura de propósito — é a decisão que não pode errar, e é a que o teste cobre.
 */
export function canaisQuePerderamONumero(
  candidatos: readonly CanalCandidato[],
  canalNovoId: string,
): string[] {
  return candidatos
    .filter((c) => c.id !== canalNovoId)
    .filter((c) => c.archived_at !== null || (c.status ?? "").toUpperCase() !== "WORKING")
    .map((c) => c.id);
}

const dormir = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export interface ResultadoDaMudanca {
  /** Canais velhos de que saíram conversas. */
  canais: number;
  movidas: number;
}

export async function conversasSeguemONumero(
  admin: SupabaseClient,
  input: {
    organizationId: string;
    canalNovoId: string;
    /** O número que o transporte diz atender AGORA (já em `WORKING`). */
    numero: string;
    pausaMs?: number;
  },
): Promise<ResultadoDaMudanca> {
  const { organizationId, canalNovoId, numero } = input;
  const pausaMs = input.pausaMs ?? PAUSA_ENTRE_LOTES_MS;
  const vazio: ResultadoDaMudanca = { canais: 0, movidas: 0 };

  // O canal novo é conferido aqui, e não confiado a quem chama: mover conversa
  // para um canal que não envia trocaria um erro por outro.
  const { data: novo, error: novoErr } = await admin
    .from("channel_sessions")
    .select("id, provider, status, archived_at")
    .eq("organization_id", organizationId)
    .eq("id", canalNovoId)
    .maybeSingle();
  if (novoErr) throw new Error(`canal_novo: ${novoErr.message}`);
  if (
    !novo ||
    novo.provider !== CHANNEL_PROVIDER_WAHA ||
    novo.archived_at !== null ||
    String(novo.status ?? "").toUpperCase() !== "WORKING"
  ) {
    return vazio;
  }

  const { data: candidatos, error: candErr } = await admin
    .from("channel_sessions")
    .select("id, status, archived_at")
    .eq("organization_id", organizationId)
    .eq("provider", CHANNEL_PROVIDER_WAHA)
    .eq("phone_number", numero)
    .neq("id", canalNovoId);
  if (candErr) throw new Error(`canais_antigos: ${candErr.message}`);

  const antigos = canaisQuePerderamONumero((candidatos ?? []) as CanalCandidato[], canalNovoId);
  const resultado: ResultadoDaMudanca = { canais: 0, movidas: 0 };

  for (const antigoId of antigos) {
    const chave = `${organizationId}:${antigoId}:${canalNovoId}`;
    if (emAndamento.has(chave)) continue;
    emAndamento.add(chave);
    try {
      let movidasDesteCanal = 0;
      for (;;) {
        const { data: lote, error: loteErr } = await admin
          .from("conversations")
          .select("id")
          .eq("organization_id", organizationId)
          .eq("channel_session_id", antigoId)
          .eq("channel", "whatsapp")
          .eq("is_group", false)
          .limit(TAMANHO_DO_LOTE);
        if (loteErr) throw new Error(`lote: ${loteErr.message}`);
        const ids = (lote ?? []).map((l) => l.id as string);
        if (ids.length === 0) break;

        // `channel_session_id = antigo` é repetido no UPDATE: se o cliente falou no
        // número novo entre o SELECT e aqui, a conversa já foi reapontada e não é
        // tocada de novo.
        const { data: movidas, error: updErr } = await admin
          .from("conversations")
          .update({ channel_session_id: canalNovoId })
          .eq("organization_id", organizationId)
          .eq("channel_session_id", antigoId)
          .in("id", ids)
          .select("id");
        if (updErr) throw new Error(`mover: ${updErr.message}`);
        movidasDesteCanal += movidas?.length ?? 0;

        // Lote que não andou não pode virar laço sem fim: o SELECT devolveria os
        // mesmos ids para sempre.
        if ((movidas?.length ?? 0) === 0 || ids.length < TAMANHO_DO_LOTE) break;
        await dormir(pausaMs);
      }

      if (movidasDesteCanal > 0) {
        resultado.canais += 1;
        resultado.movidas += movidasDesteCanal;
        await audit({
          action: "channel.conversations_moved",
          organizationId,
          resourceType: "channel_session",
          resourceId: canalNovoId,
          metadata: { de: antigoId, para: canalNovoId, conversas: movidasDesteCanal },
        });
      }
    } finally {
      emAndamento.delete(chave);
    }
  }

  return resultado;
}
