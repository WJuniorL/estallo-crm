/** Os temas prontos do formulário e o contraste do texto do botão. Puro: roda no navegador e no servidor. */

export interface CoresDoFormulario {
  botao: string;
  fundo: string;
  texto: string;
  rotulos: string;
  bordas: string;
  destaque: string;
}

export type FonteDoFormulario = "sistema" | "manrope" | "sora" | "serifada";
export type SombraDoFormulario = "nenhuma" | "leve" | "media" | "forte";

export interface TemaDoFormulario {
  id: string;
  nome: string;
  cores: CoresDoFormulario;
  fonte: FonteDoFormulario;
  fonte_titulo: FonteDoFormulario;
  sombra: SombraDoFormulario;
  raio: number;
}

export const TEMAS_DO_FORMULARIO = [
  {
    id: "classico",
    nome: "Clássico",
    cores: { botao: "#1d4ed8", fundo: "#ffffff", texto: "#1f2937", rotulos: "#374151", bordas: "#d1d5db", destaque: "#1d4ed8" },
    fonte: "manrope",
    fonte_titulo: "sora",
    sombra: "media",
    raio: 8,
  },
  {
    id: "meia_noite",
    nome: "Meia-noite",
    cores: { botao: "#3b82f6", fundo: "#0b1220", texto: "#f1f5f9", rotulos: "#cbd5e1", bordas: "#334155", destaque: "#60a5fa" },
    fonte: "manrope",
    fonte_titulo: "sora",
    sombra: "forte",
    raio: 12,
  },
  {
    id: "esmeralda",
    nome: "Esmeralda e ouro",
    cores: { botao: "#d4af37", fundo: "#08241a", texto: "#f0fdf4", rotulos: "#d1e7dd", bordas: "#2f5d4a", destaque: "#e2c15a" },
    fonte: "manrope",
    fonte_titulo: "serifada",
    sombra: "media",
    raio: 10,
  },
  {
    id: "minimalista",
    nome: "Minimalista",
    cores: { botao: "#111827", fundo: "#ffffff", texto: "#111827", rotulos: "#4b5563", bordas: "#e5e7eb", destaque: "#6b7280" },
    fonte: "sistema",
    fonte_titulo: "sistema",
    sombra: "nenhuma",
    raio: 0,
  },
  {
    id: "prestigio",
    nome: "Prestígio",
    cores: { botao: "#7a5c1e", fundo: "#fbf6ee", texto: "#3b2f1e", rotulos: "#5c4a30", bordas: "#d9c9a8", destaque: "#8a6a24" },
    fonte: "serifada",
    fonte_titulo: "serifada",
    sombra: "leve",
    raio: 4,
  },
  {
    id: "energetico",
    nome: "Energético",
    cores: { botao: "#c2410c", fundo: "#ffffff", texto: "#2e1065", rotulos: "#4c1d95", bordas: "#ddd6fe", destaque: "#c2410c" },
    fonte: "manrope",
    fonte_titulo: "sora",
    sombra: "media",
    raio: 16,
  },
  {
    id: "oceano",
    nome: "Oceano",
    cores: { botao: "#0369a1", fundo: "#f0f9ff", texto: "#0c4a6e", rotulos: "#155e75", bordas: "#a5d8f3", destaque: "#0369a1" },
    fonte: "manrope",
    fonte_titulo: "manrope",
    sombra: "leve",
    raio: 12,
  },
  {
    id: "noir",
    nome: "Noir",
    cores: { botao: "#ffffff", fundo: "#0a0a0a", texto: "#fafafa", rotulos: "#d4d4d4", bordas: "#404040", destaque: "#fafafa" },
    fonte: "sistema",
    fonte_titulo: "sistema",
    sombra: "forte",
    raio: 0,
  },
] as const satisfies readonly TemaDoFormulario[];

export const TEMA_PADRAO: TemaDoFormulario = TEMAS_DO_FORMULARIO[0];

export const temaPorId = (id: string): TemaDoFormulario =>
  TEMAS_DO_FORMULARIO.find((t) => t.id === id) ?? TEMA_PADRAO;

/** Luminância relativa (WCAG) de um `#rrggbb`. */
export function luminancia(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contraste(a: string, b: string): number {
  const [claro, escuro] = [luminancia(a), luminancia(b)].sort((x, y) => y - x) as [number, number];
  return (claro + 0.05) / (escuro + 0.05);
}

/** Texto legível sobre uma cor escolhida pela pessoa: branco ou quase preto, o que contrastar mais. */
export const textoSobre = (hex: string): string =>
  contraste(hex, "#ffffff") >= contraste(hex, "#111827") ? "#ffffff" : "#111827";
