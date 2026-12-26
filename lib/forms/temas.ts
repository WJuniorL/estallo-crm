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

/** Temas próprios da Estallo, montados com as rampas Lima, Obsidiana e Verde funcional de `app/globals.css`. */
export const TEMAS_DO_FORMULARIO = [
  {
    id: "estallo",
    nome: "Estallo",
    cores: { botao: "#435f00", fundo: "#ffffff", texto: "#161627", rotulos: "#57576c", bordas: "#dddde7", destaque: "#435f00" },
    fonte: "manrope",
    fonte_titulo: "sora",
    sombra: "leve",
    raio: 10,
  },
  {
    id: "obsidiana",
    nome: "Obsidiana",
    cores: { botao: "#acfa04", fundo: "#01000f", texto: "#f5f5fa", rotulos: "#bdbdd0", bordas: "#3f3f55", destaque: "#acfa04" },
    fonte: "manrope",
    fonte_titulo: "sora",
    sombra: "forte",
    raio: 14,
  },
  {
    id: "clarao",
    nome: "Clarão",
    cores: { botao: "#01000f", fundo: "#acfa04", texto: "#01000f", rotulos: "#1d2b00", bordas: "#587800", destaque: "#01000f" },
    fonte: "manrope",
    fonte_titulo: "sora",
    sombra: "media",
    raio: 14,
  },
  {
    id: "broto",
    nome: "Broto",
    cores: { botao: "#314700", fundo: "#f6ffe3", texto: "#1d2b00", rotulos: "#435f00", bordas: "#c4d99a", destaque: "#587800" },
    fonte: "manrope",
    fonte_titulo: "manrope",
    sombra: "leve",
    raio: 20,
  },
  {
    id: "nevoa",
    nome: "Névoa",
    cores: { botao: "#161627", fundo: "#f5f5fa", texto: "#161627", rotulos: "#57576c", bordas: "#bdbdd0", destaque: "#435f00" },
    fonte: "manrope",
    fonte_titulo: "sora",
    sombra: "nenhuma",
    raio: 6,
  },
  {
    id: "mata",
    nome: "Mata",
    cores: { botao: "#dfff99", fundo: "#1d2b00", texto: "#f6ffe3", rotulos: "#dfff99", bordas: "#587800", destaque: "#c4ff45" },
    fonte: "manrope",
    fonte_titulo: "sora",
    sombra: "media",
    raio: 10,
  },
  {
    id: "faisca",
    nome: "Faísca",
    cores: { botao: "#01000f", fundo: "#ffffff", texto: "#01000f", rotulos: "#3f3f55", bordas: "#bdbdd0", destaque: "#587800" },
    fonte: "manrope",
    fonte_titulo: "sora",
    sombra: "media",
    raio: 24,
  },
  {
    id: "penumbra",
    nome: "Penumbra",
    cores: { botao: "#f5f5fa", fundo: "#161627", texto: "#f5f5fa", rotulos: "#bdbdd0", bordas: "#57576c", destaque: "#b8fc24" },
    fonte: "manrope",
    fonte_titulo: "manrope",
    sombra: "forte",
    raio: 10,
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
