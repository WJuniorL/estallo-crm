/**
 * Mensagens que chegaram ou saíram por uma conexão diferente da mensagem
 * anterior do fio. A conversa de WhatsApp é uma por contato (migration 0725),
 * e cada mensagem guarda o próprio `channel_session_id`: o separador sai
 * daqui, calculado na hora, sem gravar nada.
 */
export function trocasDeConexao(
  mensagens: readonly { id: string; channel_session_id: string | null }[],
): Set<string> {
  const trocas = new Set<string>();
  let anterior: string | null = null;
  for (const m of mensagens) {
    if (!m.channel_session_id) continue;
    if (anterior && m.channel_session_id !== anterior) trocas.add(m.id);
    anterior = m.channel_session_id;
  }
  return trocas;
}
