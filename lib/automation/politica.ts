/**
 * O que interrompe quem está NO MEIO de uma regra que espera. Mora em
 * `automation_rules.settings` e é copiada para a execução no disparo
 * (`state.politica`): editar a regra não muda quem já está andando.
 */
export interface PoliticaDaRegra {
  /** O cliente respondeu: encerra, em vez de seguir. */
  cancelar_ao_responder: boolean;
  /** Alguém da equipe assumiu a conversa: encerra antes do próximo passo. */
  cancelar_com_humano: boolean;
}

export function lerPolitica(bruto: unknown): PoliticaDaRegra {
  const o = bruto && typeof bruto === "object" ? (bruto as Record<string, unknown>) : {};
  return {
    cancelar_ao_responder: o.cancelar_ao_responder === true,
    cancelar_com_humano: o.cancelar_com_humano === true,
  };
}
