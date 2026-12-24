/**
 * A identidade da EMPRESA (`organizations.settings.branding`), usada só nos
 * documentos comerciais dela (proposta em PDF). A interface, os e-mails e os
 * ícones são sempre da Estallo.
 */
export type MarcaDaOrganizacao = {
  readonly app_name: string | null;
  readonly accent_hex: string | null;
  readonly logo_path: string | null;
};

const texto = (valor: unknown): string | null => (typeof valor === "string" ? valor : null);

/** Lê o envelope sem confiar na forma dele: jsonb antigo ou corrompido vira `null`. */
export function marcaDaOrganizacaoDeSettings(settings: unknown): MarcaDaOrganizacao | null {
  if (typeof settings !== "object" || settings === null || Array.isArray(settings)) return null;
  const bruto = (settings as Record<string, unknown>).branding;
  if (typeof bruto !== "object" || bruto === null || Array.isArray(bruto)) return null;
  const envelope = bruto as Record<string, unknown>;
  return {
    app_name: texto(envelope.app_name),
    accent_hex: texto(envelope.accent_hex),
    logo_path: texto(envelope.logo_path),
  };
}
