/**
 * Os pacotes de recarga de Otis Coins. Fonte ÚNICA de quantidade e preço: a tela
 * mostra daqui e o checkout cobra daqui (o crédito confere contra o que ficou
 * registrado na sessão). O
 * navegador só manda o `id`.
 */
export const PACOTES_DE_RECARGA = [
  { id: "coins_1000", coins: 1000, precoCents: 6_900 },
  { id: "coins_2500", coins: 2500, precoCents: 14_700 },
  { id: "coins_10000", coins: 10_000, precoCents: 49_700 },
  { id: "coins_30000", coins: 30_000, precoCents: 119_700 },
] as const;

export type PacoteDeRecarga = (typeof PACOTES_DE_RECARGA)[number];
export const IDS_DE_PACOTE = ["coins_1000", "coins_2500", "coins_10000", "coins_30000"] as const;

export function pacoteDeRecarga(id: string | undefined): PacoteDeRecarga | null {
  return PACOTES_DE_RECARGA.find((p) => p.id === id) ?? null;
}

/**
 * Com a chave de TESTE a compra não custa nada e os coins são de verdade: só o
 * administrador da plataforma (que também precisa ser admin da empresa) compra.
 */
export function recargaLiberada(
  modo: "teste" | "producao",
  quem: { is_platform_admin: boolean; platform_admin_scope?: string | null },
): boolean {
  return modo === "producao" || (quem.is_platform_admin && quem.platform_admin_scope === "full");
}
