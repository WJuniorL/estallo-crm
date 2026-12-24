// Gera public/favicon.ico (16, 32 e 48 px) a partir do símbolo oficial. Uso: node scripts/gerar-favicon.mjs
import { readFileSync, writeFileSync } from "node:fs";

import sharp from "sharp";

const simbolo = readFileSync("public/assets/marca/simbolo-fundo-escuro.svg");
const LADO = 480;
const marca = await sharp(simbolo, { density: 300 }).resize(Math.round(LADO * 0.78)).png().toBuffer();
const fundo = Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${LADO}" height="${LADO}"><rect width="${LADO}" height="${LADO}" rx="${LADO * 0.22}" fill="#01000f"/></svg>`,
);
const ladrilho = await sharp(fundo).composite([{ input: marca, gravity: "centre" }]).png().toBuffer();
const pngs = await Promise.all([16, 32, 48].map((t) => sharp(ladrilho).resize(t).png().toBuffer().then((b) => [t, b])));

const cabecalho = Buffer.alloc(6 + 16 * pngs.length);
cabecalho.writeUInt16LE(1, 2);
cabecalho.writeUInt16LE(pngs.length, 4);
let posicao = cabecalho.length;
pngs.forEach(([t, b], i) => {
  const o = 6 + 16 * i;
  cabecalho.writeUInt8(t, o);
  cabecalho.writeUInt8(t, o + 1);
  cabecalho.writeUInt16LE(1, o + 4);
  cabecalho.writeUInt16LE(32, o + 6);
  cabecalho.writeUInt32LE(b.length, o + 8);
  cabecalho.writeUInt32LE(posicao, o + 12);
  posicao += b.length;
});
writeFileSync("public/favicon.ico", Buffer.concat([cabecalho, ...pngs.map(([, b]) => b)]));
