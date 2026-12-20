/** Gerado por extrairRegua(app/globals.css); conferido por branding-regua-do-produto.test.ts. */
import type { Regua } from "./contraste";
export const REGUA_DO_PRODUTO: Regua = {
  rampaDoProduto: [
    "#f6ffe3",
    "#ebebf4",
    "#dfff99",
    "#c4ff45",
    "#b8fc24",
    "#acfa04",
    "#82b902",
    "#587800",
    "#435f00",
    "#314700",
    "#1d2b00",
  ],
  claro: {
    nome: "claro",
    base: [
      {
        chave: "--color-bg",
        hex: "#f5f5fa",
      },
      {
        chave: "--color-surface",
        hex: "#ffffff",
      },
      {
        chave: "--color-surface-elevated",
        hex: "#ebebf4",
      },
    ],
    tingidas: [
      {
        chave: "--color-accent-soft",
        fonte: {
          tipo: "grau",
          indice: 1,
          alfa: 1,
        },
      },
    ],
    papeis: [
      {
        token: "--color-accent",
        tipo: "componente",
        fonte: {
          tipo: "grau",
          indice: 8,
          alfa: 1,
        },
        contra: null,
      },
      {
        token: "--color-accent-fg",
        tipo: "texto",
        fonte: {
          tipo: "frenteCalculada",
          sobre: {
            tipo: "grau",
            indice: 8,
            alfa: 1,
          },
        },
        contra: [
          {
            tipo: "grau",
            indice: 8,
            alfa: 1,
          },
        ],
      },
      {
        token: "--color-accent-hover",
        tipo: "componente",
        fonte: {
          tipo: "grau",
          indice: 9,
          alfa: 1,
        },
        contra: null,
      },
      {
        token: "--ring",
        tipo: "componente",
        fonte: {
          tipo: "grau",
          indice: 8,
          alfa: 1,
        },
        contra: null,
      },
      {
        token: "::selection/color",
        tipo: "texto",
        fonte: {
          tipo: "grau",
          indice: 10,
          alfa: 1,
        },
        contra: [
          {
            tipo: "grau",
            indice: 2,
            alfa: 1,
          },
        ],
      },
      {
        token: ":focus-visible/outline",
        tipo: "componente",
        fonte: {
          tipo: "grau",
          indice: 8,
          alfa: 1,
        },
        contra: null,
      },
    ],
    semanticas: [
      {
        nome: "success",
        hex: "#216b40",
      },
      {
        nome: "warning",
        hex: "#92500b",
      },
      {
        nome: "error",
        hex: "#a72b36",
      },
      {
        nome: "info",
        hex: "#315b78",
      },
    ],
    neutros: [
      "#f5f5fa",
      "#ebebf4",
      "#dddde7",
      "#bdbdd0",
      "#818199",
      "#626276",
      "#57576c",
      "#3f3f55",
      "#2b2b40",
      "#161627",
      "#01000f",
    ],
    indices: {
      accent: 8,
      hover: 9,
      soft: 1,
    },
    alfaDoSoft: 1,
  },
  escuro: {
    nome: "escuro",
    base: [
      {
        chave: "--color-bg",
        hex: "#01000f",
      },
      {
        chave: "--color-surface",
        hex: "#111022",
      },
      {
        chave: "--color-surface-elevated",
        hex: "#1b1b31",
      },
    ],
    tingidas: [
      {
        chave: "--color-accent-soft",
        fonte: {
          tipo: "literal",
          hex: "#a7acdd",
          alfa: 0.16,
        },
      },
    ],
    papeis: [
      {
        token: "--color-accent",
        tipo: "componente",
        fonte: {
          tipo: "grau",
          indice: 7,
          alfa: 1,
        },
        contra: null,
      },
      {
        token: "--color-accent-fg",
        tipo: "texto",
        fonte: {
          tipo: "frenteCalculada",
          sobre: {
            tipo: "grau",
            indice: 7,
            alfa: 1,
          },
        },
        contra: [
          {
            tipo: "grau",
            indice: 7,
            alfa: 1,
          },
        ],
      },
      {
        token: "--color-accent-hover",
        tipo: "componente",
        fonte: {
          tipo: "grau",
          indice: 8,
          alfa: 1,
        },
        contra: null,
      },
      {
        token: "--ring",
        tipo: "componente",
        fonte: {
          tipo: "grau",
          indice: 5,
          alfa: 1,
        },
        contra: null,
      },
      {
        token: '[data-theme="dark"] ::selection/color',
        tipo: "texto",
        fonte: {
          tipo: "grau",
          indice: 0,
          alfa: 1,
        },
        contra: [
          {
            tipo: "grau",
            indice: 7,
            alfa: 1,
          },
        ],
      },
      {
        token: '[data-theme="dark"] :focus-visible/outline-color',
        tipo: "componente",
        fonte: {
          tipo: "grau",
          indice: 5,
          alfa: 1,
        },
        contra: null,
      },
    ],
    semanticas: [
      {
        nome: "success",
        hex: "#a4dfb4",
      },
      {
        nome: "warning",
        hex: "#ffd091",
      },
      {
        nome: "error",
        hex: "#ffaab1",
      },
      {
        nome: "info",
        hex: "#aed3f0",
      },
    ],
    neutros: [
      "#f5f5fa",
      "#ebebf4",
      "#c5c5d7",
      "#adadc5",
      "#9494ad",
      "#626276",
      "#36364e",
      "#1b1b31",
      "#111022",
      "#01000f",
      "#000000",
    ],
    indices: {
      accent: 7,
      hover: 8,
      soft: null,
    },
    alfaDoSoft: 0.16,
  },
};
