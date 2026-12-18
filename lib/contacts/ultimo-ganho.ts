/**
 * "Último ganho" em dias corridos do calendário local: hoje, ontem, "2 dias atrás"…
 * Conta DIAS DE CALENDÁRIO (e não blocos de 24h), para que um ganho de ontem às 23h
 * seja "ontem" às 8h de hoje.
 */
export function diasDesdeOGanho(iso: string, agora: Date = new Date()): number {
  const ganho = new Date(iso);
  const aMeiaNoite = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return Math.max(0, Math.round((aMeiaNoite(agora) - aMeiaNoite(ganho)) / 86_400_000));
}

export function rotuloDoUltimoGanho(
  iso: string | null | undefined,
  t: (texto: string) => string,
  agora: Date = new Date(),
): string {
  if (!iso) return "—";
  const dias = diasDesdeOGanho(iso, agora);
  if (dias === 0) return t("hoje");
  if (dias === 1) return t("ontem");
  return `${dias} ${t("dias atrás")}`;
}
