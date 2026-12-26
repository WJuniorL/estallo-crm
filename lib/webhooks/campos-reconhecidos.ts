/**
 * Nomes de campo que o webhook de entrada reconhece como nome, telefone e
 * e-mail. Fora de `inbound.ts` porque a tela de Webhooks mostra esta mesma
 * lista, e aquele módulo usa `node:crypto`, que não vai para o navegador.
 */
export const DEFAULT_FIELD_MAP = {
  name: ["name", "nome", "full_name", "fullname"],
  phone: ["phone", "telefone", "whatsapp", "celular", "phone_number", "tel"],
  email: ["email", "e-mail", "mail"],
};
