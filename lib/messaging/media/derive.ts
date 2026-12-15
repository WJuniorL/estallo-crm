/**
 * Derivação textual de mídia (Onda 3, camada UNIVERSAL). Puro: as capacidades
 * (transcrição, visão, extração de pdf) são injetadas — o worker as monta com as
 * credenciais BYOK da org. O resultado é texto que qualquer modelo de chat lê.
 */
import { strFromU8, unzipSync } from "fflate";

import { parseImportFile } from "@/lib/crm-b2b/spreadsheet";
import { MidiaNaoLegivelError } from "@/lib/messaging/media/derivable";
import type { TranscriptionProvider } from "@/lib/messaging/media/transcription";

const MAX_DERIVED_CHARS = 8000;
/** Teto do XML descompactado de um DOCX: o zip comprime muito e o teto de entrada não basta. */
const MAX_DOCX_XML_BYTES = 40 * 1024 * 1024;
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";


function textoDoDocx(buffer: Buffer): string {
  const xml = unzipSync(new Uint8Array(buffer), {
    filter: (f) => f.name === "word/document.xml" && f.originalSize <= MAX_DOCX_XML_BYTES,
  })["word/document.xml"];
  if (!xml) throw new MidiaNaoLegivelError("não consegui abrir o documento do Word");
  const entidades: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
  return strFromU8(xml)
    .replace(/<\/w:p>/g, "\n")
    .replace(/<w:tab\/>/g, "\t")
    .replace(/<[^>]+>/g, "")
    .replace(/&(amp|lt|gt|quot|apos);/g, (_, e: string) => entidades[e]!);
}

async function textoDoDocumento(buffer: Buffer, mime: string, deps: DeriveDeps): Promise<string> {
  if (mime === "application/pdf") return deps.extractPdf(buffer);
  if (mime === "text/plain" || mime === "text/csv" || mime === "text/markdown") return buffer.toString("utf8");
  if (mime === DOCX) return textoDoDocx(buffer);
  if (mime === XLSX) {
    const lido = await parseImportFile(new Uint8Array(buffer).buffer, "planilha.xlsx");
    // ponytail: reusa o leitor do import (2 MB, 2.000 linhas, primeira aba);
    // planilha maior fica como "não li" até alguém precisar de mais.
    if (!lido.ok) throw new MidiaNaoLegivelError("não consegui ler a planilha");
    return [lido.sheet.headers, ...lido.sheet.rows].map((linha) => linha.join(" | ")).join("\n");
  }
  throw new MidiaNaoLegivelError(`o formato ${mime || "do arquivo"} não é lido pela IA`);
}

export interface DeriveDeps {
  transcriber: TranscriptionProvider;
  describeImage(buffer: Buffer, mime: string): Promise<string>;
  extractPdf(buffer: Buffer): Promise<string>;
  /** Onda 3.1: derivação de vídeo (ffmpeg → áudio+frames). Ausente = vídeo não derivado. */
  deriveVideo?: (buffer: Buffer, mime: string) => Promise<string>;
}

export async function deriveMediaText(
  kind: string,
  buffer: Buffer,
  mime: string,
  deps: DeriveDeps,
): Promise<string> {
  const base = mime.split(";")[0]!.trim().toLowerCase();
  let text = "";
  if (kind === "audio") {
    text = await deps.transcriber.transcribe(buffer, mime);
  } else if (kind === "document") {
    text = await textoDoDocumento(buffer, base, deps);
  } else if (kind === "image") {
    text = await deps.describeImage(buffer, mime);
  } else if (kind === "video" && deps.deriveVideo) {
    text = await deps.deriveVideo(buffer, mime);
  }
  // sticker (e vídeo sem deriveVideo): sem derivado.
  return (text ?? "").slice(0, MAX_DERIVED_CHARS);
}
