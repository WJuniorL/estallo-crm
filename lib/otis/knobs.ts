/** Knob numérico lido do ambiente. Vazio, negativo ou lixo caem no padrão. */
export function numeroDoAmbiente(nome: string, padrao: number): number {
  const bruto = process.env[nome]?.trim();
  const n = bruto ? Number(bruto) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : padrao;
}
