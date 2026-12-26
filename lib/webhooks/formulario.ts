export type ValorNumericoWebhook = { ok: true; value: number | null } | { ok: false };

/** Converte e valida número decimal enviado por um campo numérico configurado. */
export function normalizarNumeroDeFormulario(value: unknown): ValorNumericoWebhook {
  if (value === undefined || value === null || value === "") return { ok: true, value: null };
  if (typeof value === "number") {
    return Number.isFinite(value) ? { ok: true, value } : { ok: false };
  }
  if (typeof value !== "string") return { ok: false };
  const raw = value.trim();
  if (!/^-?\d+(?:\.\d+)?$/.test(raw)) return { ok: false };
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? { ok: true, value: parsed } : { ok: false };
}

/** Converte BRL em número JSON, aceitando o formato exibido no formulário. */
export function normalizarMoedaBRLDeFormulario(value: unknown): ValorNumericoWebhook {
  if (value === undefined || value === null || value === "") return { ok: true, value: null };
  if (typeof value === "number") {
    return Number.isFinite(value) ? { ok: true, value } : { ok: false };
  }
  if (typeof value !== "string") return { ok: false };
  const raw = value.trim().replace(/^R\$\s*/i, "").replace(/\s/g, "");
  if (!raw) return { ok: true, value: null };
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(raw)) return { ok: false };
  const parsed = Number(raw.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(parsed) && parsed >= 0 ? { ok: true, value: parsed } : { ok: false };
}
