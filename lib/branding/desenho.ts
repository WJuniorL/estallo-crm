/**
 * Geometria da marca Estallo — identidade refinada (kit "ESTALLO · Identidade refinada"),
 * extraída das matrizes oficiais `estallo-simbolo-mestre.svg` e `estallo-lettering-mestre.svg`
 * (cópias do kit em `docs/brand/kit/`; as composições servidas pelo aplicativo estão em
 * `public/assets/marca/`). O símbolo são cinco formas e o raio diagonal; os retângulos
 * arredondados da matriz estão aqui como caminhos, sem alterar medida nenhuma. O lettering é
 * contorno independente de fonte. O desenho não se recolore nem se refaz — só as CORES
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
      d: "M 29.25 63.25 L 128.75 63.25 A 15 15 0 0 1 143.75 78.25 L 143.75 86.5 A 15 15 0 0 1 128.75 101.5 L 29.25 101.5 A 15 15 0 0 1 14.25 86.5 L 14.25 78.25 A 15 15 0 0 1 29.25 63.25 Z",
      papel: "principal",
    },
    {
      d: "M 15 121.5 L 132 121.5 A 15 15 0 0 1 147 136.5 L 147 145 A 15 15 0 0 1 132 160 L 15 160 A 15 15 0 0 1 0 145 L 0 136.5 A 15 15 0 0 1 15 121.5 Z",
      papel: "principal",
    },
    {
      d: "M 173.25 0 L 179 0 A 16 16 0 0 1 195 16 L 195 71.75 A 16 16 0 0 1 179 87.75 L 173.25 87.75 A 16 16 0 0 1 157.25 71.75 L 157.25 16 A 16 16 0 0 1 173.25 0 Z",
      papel: "principal",
    },
    {
      d: "M 15 181 H 99 A 49 49 0 0 1 99 279 H 83 A 16 16 0 0 1 67 263 V 257 A 16 16 0 0 1 83 241 H 99 A 11 11 0 0 0 99 219 H 15 A 15 15 0 0 1 0 204 V 196 A 15 15 0 0 1 15 181 Z",
      papel: "principal",
    },
    {
      d: "M 192 145 H 267.5 A 15.5 15.5 0 0 1 283 160.5 V 167.5 A 15.5 15.5 0 0 1 267.5 183 H 208.5 A 10 10 0 0 0 198.5 193 V 263.5 A 15.5 15.5 0 0 1 183 279 H 177 A 15.5 15.5 0 0 1 161.5 263.5 V 175.5 A 30.5 30.5 0 0 1 192 145 Z",
      papel: "principal",
    },
    {
      d: "M 201.5633 95.7563 L 249.0397 49.9088 A 18.5 18.5 0 0 1 275.1987 50.3654 L 275.8933 51.0848 A 18.5 18.5 0 0 1 275.4367 77.2437 L 227.9603 123.0912 A 18.5 18.5 0 0 1 201.8013 122.6346 L 201.1067 121.9152 A 18.5 18.5 0 0 1 201.5633 95.7563 Z",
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
  // Fundo claro: oliva e lima do kit (27/28/29): barras oliva, traço diagonal lima, palavra noturna.
  claro: { simbolo: "#435f00", raio: "#acfa04", nome: "#01000f", sufixo: "#57576c" },
  // Fundo escuro: colorida · texto branco do kit.
  escuro: { simbolo: "#acfa04", raio: "#435f00", nome: "#ffffff", sufixo: "#c5c5d7" },
} as const;
