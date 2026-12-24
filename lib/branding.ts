/** Identidade do produto: uma só, em todas as telas, e-mails e ícones. */
export const DEFAULT_APP_NAME = "Estallo CRM";

/** Para onde vai o "Falar com a equipe Estallo" das telas de erro. */
export const EMAIL_DE_SUPORTE = "suporte@estallo.com.br";
export const LINK_DE_SUPORTE = `mailto:${EMAIL_DE_SUPORTE}`;

/** O WhatsApp da equipe Estallo, só dígitos com o 55. */
export const WHATSAPP_DA_EQUIPE = "5577988274601";
export const linkDoWhatsappDaEquipe = (mensagem: string): string =>
  `https://wa.me/${WHATSAPP_DA_EQUIPE}?text=${encodeURIComponent(mensagem)}`;
