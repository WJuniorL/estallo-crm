export const NOTIFY_KINDS = {
  message_inbound: { sound: "message", tagPrefix: "msg" },
  alerts_toggle: { sound: "success", tagPrefix: "alerts" },
  lead_assigned: { sound: "attention", tagPrefix: "lead-assigned" },
  lead_won: { sound: "success", tagPrefix: "lead-won" },
  lead_lost: { sound: "failure", tagPrefix: "lead-lost" },
  mention: { sound: "attention", tagPrefix: "mention" },
  call_inbound: { sound: "attention", tagPrefix: "call-inbound" },
  // Sem som próprio: quem toca é o som da organização (`useSonsDaCentral`).
  // O prefixo `aviso` é o mesmo do push do servidor (`push-dos-avisos.ts`),
  // então a bandeja troca um pelo outro em vez de mostrar os dois.
  handoff: { sound: null, tagPrefix: "aviso" },
  // Prefixo `aviso` pelo mesmo motivo; o saldo não tem som da organização.
  otis_coins: { sound: "attention", tagPrefix: "aviso" },
} as const;

export type NotifyKind = keyof typeof NOTIFY_KINDS;
