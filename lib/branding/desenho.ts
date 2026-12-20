/**
 * Geometria da marca Estallo — extraída dos SVGs oficiais do kit (Estallo v2.3),
 * sem alteração: `horizontal-fundo-claro.svg` e `simbolo-fundo-claro.svg` (cópias
 * em `public/assets/marca/`). O símbolo e o lettering são contornos geométricos
 * independentes de fonte; o desenho não se recolore nem se refaz — só as CORES
 * mudam por tema (`CORES_DA_MARCA`).
 *
 * Papéis de cor: `principal` = barras, gancho e cotovelo; `raio` = o raio diagonal;
 * `nome` = a palavra "estallo".
 */
export const SIMBOLO = {
  viewBox: "0 0 331 331",
  transform: "translate(24 26) scale(1)",
  paths: [
    {
      d: "M 34 64 H 125 A 19 19 0 0 1 144 83 V 83 A 19 19 0 0 1 125 102 H 34 A 19 19 0 0 1 15 83 V 83 A 19 19 0 0 1 34 64 Z",
      papel: "principal",
    },
    {
      d: "M 19 122 H 128 A 19 19 0 0 1 147 141 V 141 A 19 19 0 0 1 128 160 H 19 A 19 19 0 0 1 0 141 V 141 A 19 19 0 0 1 19 122 Z",
      papel: "principal",
    },
    {
      d: "M 176 0 H 176 A 19 19 0 0 1 195 19 V 69 A 19 19 0 0 1 176 88 H 176 A 19 19 0 0 1 157 69 V 19 A 19 19 0 0 1 176 0 Z",
      papel: "principal",
    },
    {
      d: "M 19 181 H 100 A 48.5 48.5 0 0 1 100 278 H 89 A 19 19 0 0 1 89 240 H 100 A 10.5 10.5 0 0 0 100 219 H 19 A 19 19 0 0 1 19 181 Z",
      papel: "principal",
    },
    {
      d: "M 191 145 H 264 A 19 19 0 0 1 264 183 H 201 V 260 A 19 19 0 0 1 163 260 V 173 A 28 28 0 0 1 191 145 Z",
      papel: "principal",
    },
    {
      d: "M 201.8603 95.2763 L 248.8603 50.2763 A 19 19 0 0 1 275.1397 77.7237 L 228.1397 122.7237 A 19 19 0 0 1 201.8603 95.2763 Z",
      papel: "raio",
    },
  ],
} as const;

export const LOGOTIPO = {
  viewBox: "0 0 1185 335",
  /** Posição do símbolo e do lettering dentro do viewBox (do SVG oficial). */
  transformSimbolo: "translate(32 28) scale(1)",
  transformNome: "translate(353 68.89535) scale(1.8604651) translate(-12 -24)",
  /** Onde a palavra termina (viewBox) — o descritor "CRM" começa daqui. */
  paths: [
    {
      d: "M 52.5 49.8       C 29.5 49.8 12 67.4 12 90.1       C 12 113.4 29.2 130 53.3 130       C 69.5 130 81.6 123.6 88 113.8       L 74 102.4       C 68.8 108.8 62.4 112 53.6 112       C 43 112 35.2 105.8 33.3 95.2       H 91.7 V 88.2       C 91.7 66.4 76.4 49.8 52.5 49.8 Z       M 33.6 82.1       C 35.9 73.3 43.3 67.4 52.6 67.4       C 62 67.4 69.4 73.3 71.4 82.1 Z",
      papel: "nome",
    },
    {
      d: "M 126.0 49.8       C 138.3 49.8 148.3 55.2 154.0 63.6       L 142.4 75.1       C 137.5 69.5 133.0 66.8 126.8 66.8       C 120.4 66.8 116.3 69.2 116.3 73.7       C 116.3 78.3 122.3 80.0 130.5 82.7       C 143.0 86.816 155.0 91.8 155.0 106.4       C 155.0 121.2 142.7 130.0 125.5 130.0       C 112.0 130.0 100.0 124.3 92.7 115.4       L 105.1 103.0       C 111.4 110.1 117.9 113.0 125.7 113.0       C 132.1 113.0 135.4 110.4 135.4 106.4       C 135.4 101.4 129.3 99.7 121.0 97.0       C 108.3 92.869 96.0 88.7 96.0 74.0       C 96.0 60.2 108.7 49.8 126.0 49.8 Z",
      papel: "nome",
    },
    {
      d: "M 161 33.5 H 182 V 51 H 205 V 70 H 182 V 95       C 182 105.5 187 111 197.5 111       H 205 V 129.5 H 195       C 174 129.5 161 119.2 161 96.5 Z",
      papel: "nome",
    },
    {
      d: "M 244.4 49.8       C 222.8 49.8 206 67.3 206 89.9       C 206 112.5 222.8 130 244.4 130       C 254.8 130 263 126.3 269 119.8       V 129.2 H 290 V 51.2 H 269 V 59.7       C 263 53.2 254.8 49.8 244.4 49.8 Z       M 269.3 90       A 21 21.2 0 1 1 227.3 90       A 21 21.2 0 1 1 269.3 90 Z",
      papel: "nome",
    },
    { d: "M 299 24 H 320.3 V 129.2 H 299 Z", papel: "nome" },
    { d: "M 329.5 24 H 350.8 V 129.2 H 329.5 Z", papel: "nome" },
    {
      d: "M 442 89.9       A 42.5 40.1 0 1 1 357 89.9       A 42.5 40.1 0 1 1 442 89.9 Z       M 420.6 89.9       A 21.4 21.2 0 1 1 377.8 89.9       A 21.4 21.2 0 1 1 420.6 89.9 Z",
      papel: "nome",
    },
  ],
} as const;

export const CORES_DA_MARCA = {
  claro: { simbolo: "#435f00", raio: "#01000f", nome: "#01000f", sufixo: "#57576c" },
  escuro: { simbolo: "#acfa04", raio: "#435f00", nome: "#ffffff", sufixo: "#c5c5d7" },
} as const;
