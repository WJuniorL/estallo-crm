/**
 * O CANAL QUE DIZ "CONECTADO" E NÃO RECEBE NADA.
 *
 * ─── O defeito, medido ──────────────────────────────────────────────────────
 *
 * Em 04/12/2026 o servidor de WhatsApp (WAHA 2026.7.2) deixou dois números
 * `WORKING` que não entregavam mais nenhuma mensagem: a conexão caía a cada
 * ~50 min com `Stream Errored (ack)` e o lote offline nunca virava webhook. O
 * CRM perguntava "você está WORKING?", ouvia "sim" e ficava em paz. Um dos
 * canais recebia de 5 a 70 mensagens por dia e passou dias em zero — lead
 * perdido sem um único alarme.
 *
 * O `channel-health` só mede o ESTADO da sessão. Estado não é entrega: este
 * arquivo mede a coisa que o operador sente — chegou mensagem?
 *
 * ─── A regra, e o teto dela ─────────────────────────────────────────────────
 *
 * Canal `WORKING` que tinha movimento (≥ 3 conversas com mensagem recebida nos
 * últimos 8 dias) e passou 24 h sem NENHUMA entrada. Mede-se por
 * `conversations.last_inbound_at`, que já existe: nenhuma migration, e como o
 * silêncio é medido DEPOIS da última entrada, cada conversa tem aqui a sua
 * última mensagem — que é exatamente o que a coluna guarda.
 *
 * Teto conhecido (ponytail: limiar fixo, sem sazonalidade): um negócio que
 * fecha no fim de semana pode abrir um aviso `warn` no domingo. Ele fecha sozinho
 * na primeira mensagem de segunda, e `warn` (não `critical`) é o preço de não
 * gritar por isso. Se incomodar, o upgrade é um limiar por canal aprendido do
 * histórico de horas.
 *
 * ─── O laço de retorno ──────────────────────────────────────────────────────
 *
 * O aviso é um episódio do `channel-health` (`health.ts`): abre uma vez, e fecha
 * sozinho quando uma observação que MEDIU o silêncio o vê acabar.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

/** Horas sem nenhuma entrada, num canal com movimento, até avisar. */
export const HORAS_ATE_AVISAR = 24;
/** Quantas conversas com entrada recente fazem do canal um canal "com movimento". */
export const MIN_CONVERSAS_COM_MOVIMENTO = 3;
/** Janela em que se procura movimento. */
export const JANELA_DIAS = 8;

const HORA_MS = 3_600_000;

export interface SilencioDoCanal {
  /** Horas desde a última entrada (arredondado para baixo). */
  horas: number;
}

/**
 * A decisão, pura. `entradas` são os `last_inbound_at` das conversas do canal
 * dentro da janela; `null` = canal com movimento e entrando mensagem, ou sem
 * movimento suficiente para estranhar o silêncio.
 *
 * `desdeQueFunciona` é `last_status_change_at`: canal que acabou de voltar a
 * `WORKING` (QR novo, reinício) ainda não teve 24 h para receber, e avisar ali
 * seria o aviso do próprio reparo.
 */
export function medirSilencio(
  entradas: readonly (string | null)[],
  agora: Date,
  desdeQueFunciona: string | null,
): SilencioDoCanal | null {
  const instantes = entradas
    .map((e) => (e ? new Date(e).getTime() : NaN))
    .filter((t) => !Number.isNaN(t));
  if (instantes.length < MIN_CONVERSAS_COM_MOVIMENTO) return null;

  const limite = HORAS_ATE_AVISAR * HORA_MS;
  const ultima = Math.max(...instantes);
  const silencio = agora.getTime() - ultima;
  if (silencio < limite) return null;

  const desde = desdeQueFunciona ? new Date(desdeQueFunciona).getTime() : NaN;
  if (!Number.isNaN(desde) && agora.getTime() - desde < limite) return null;

  return { horas: Math.floor(silencio / HORA_MS) };
}

/**
 * Lê e mede. Devolve `undefined` quando NÃO deu para medir (erro de leitura):
 * "não medi" nunca pode fechar um aviso aberto, e é diferente de `null`, que
 * quer dizer "medi, e está recebendo".
 */
export async function lerSilencioDoCanal(
  admin: SupabaseClient,
  sessao: { id: string; organization_id: string; last_status_change_at: string | null },
  agora: Date = new Date(),
): Promise<SilencioDoCanal | null | undefined> {
  const desde = new Date(agora.getTime() - JANELA_DIAS * 24 * HORA_MS).toISOString();
  const { data, error } = await admin
    .from("conversations")
    .select("last_inbound_at")
    .eq("organization_id", sessao.organization_id)
    .eq("channel_session_id", sessao.id)
    .gte("last_inbound_at", desde)
    .order("last_inbound_at", { ascending: false })
    .limit(20);
  if (error) return undefined;
  return medirSilencio(
    (data ?? []).map((r) => (r as { last_inbound_at: string | null }).last_inbound_at),
    agora,
    sessao.last_status_change_at,
  );
}
