/**
 * Tipos canônicos de mídia do messaging — camada provider-agnóstica.
 * Hoje só o WAHA produz mídia; a Meta Cloud API (futura) implementa a mesma
 * interface de fetch e o resto do sistema não muda (spec Onda 0).
 */

/** Teto do arquivo RECEBIDO pelo WhatsApp (inclusivo). O bucket aceita 50 MB. */
export const MAX_INBOUND_MEDIA_BYTES = 15 * 1024 * 1024;
/** Teto do arquivo que a equipe ENVIA pelo painel (inclusivo). */
export const MAX_OUTBOUND_MEDIA_BYTES = 16 * 1024 * 1024;

export const AVISO_MIDIA_ACIMA_DO_LIMITE =
  "O arquivo ultrapassa o tamanho máximo. Veja direto no WhatsApp.";

export interface FetchedMedia {
  buffer: Buffer;
  mime: string;
}

export class MediaTooLargeError extends Error {
  constructor() {
    super(`media exceeds ${MAX_INBOUND_MEDIA_BYTES} bytes`);
    this.name = "MediaTooLargeError";
  }
}

/** Lê o corpo de um download de mídia, abortando assim que passa do teto de entrada. */
export async function lerMidiaComTeto(res: Response): Promise<Buffer> {
  if (Number(res.headers.get("content-length") ?? 0) > MAX_INBOUND_MEDIA_BYTES) {
    await res.body?.cancel();
    throw new MediaTooLargeError();
  }
  const reader = res.body?.getReader();
  if (!reader) throw new Error("A mídia retornou um corpo vazio.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_INBOUND_MEDIA_BYTES) {
        await reader.cancel();
        throw new MediaTooLargeError();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks);
}

const MIME_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "video/mp4": "mp4",
  "application/mp4": "mp4", // WAHA/NOWEB anuncia vídeo do WhatsApp com esse mime
  "video/3gpp": "3gp",
  "audio/ogg": "ogg",
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "audio/aac": "aac",
  "audio/amr": "amr",
  "audio/webm": "webm",
  "application/pdf": "pdf",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.ms-excel": "xls",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.ms-powerpoint": "ppt",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
  "text/plain": "txt",
  "text/csv": "csv",
  "application/zip": "zip",
};

export function extFromMime(mime: string): string {
  const base = (mime ?? "").split(";")[0]!.trim().toLowerCase();
  return MIME_EXT[base] ?? "bin";
}

/** Path canônico no bucket whatsapp-media: {org}/{conversa}/{mensagem}.{ext} */
export function storagePathFor(
  orgId: string,
  conversationId: string,
  messageId: string,
  mime: string,
): string {
  return `${orgId}/${conversationId}/${messageId}.${extFromMime(mime)}`;
}
