"use client";
import { useEffect, useRef, useState } from "react";

import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useT } from "@/hooks/i18n/useT";
import { AVISO_MIDIA_ACIMA_DO_LIMITE, extFromMime } from "@/lib/messaging/media/types";
import { DownloadSimple, FileText, ImageIcon } from "@/lib/ui/icons";
import { cn } from "@/lib/utils";

import { formatBytes, mediaFileLabel, mediaSrc } from "./media-utils";

const ROTULOS = {
  image: "Imagem",
  video: "Vídeo",
  sticker: "Figurinha",
  document: "Documento",
  audio: "Áudio",
} as const;

interface Props {
  messageId: string;
  tipo: keyof typeof ROTULOS;
  mime: string | null;
  sizeBytes: number | null;
  storagePath?: string | null;
  fileName?: string | null;
  isOutbound?: boolean;
  /** Fonte alternativa para mídia de NOTA interna (#1863, F3). */
  src?: string;
  /** Acima do teto de entrada: não há o que baixar. */
  acimaDoLimite?: boolean;
  /** O provedor não entregou o arquivo: idem. */
  indisponivel?: boolean;
  /** Motivo de a IA não ter lido, para o atendente. */
  naoLida?: string | null;
}

/**
 * Cartão de anexo: o navegador só pede o arquivo depois do clique, e cada clique
 * baixa só este. Imagem, figurinha e vídeo aparecem no lugar; documento é salvo.
 */
export function AnexoSobDemanda({
  messageId,
  tipo,
  mime,
  sizeBytes,
  storagePath = null,
  fileName,
  isOutbound = false,
  src,
  acimaDoLimite,
  indisponivel,
  naoLida,
}: Props) {
  const t = useT();
  const [estado, setEstado] = useState<"parado" | "baixando" | "erro">("parado");
  const [url, setUrl] = useState<string | null>(null);
  const [ampliada, setAmpliada] = useState(false);
  const urlRef = useRef<string | null>(null);
  useEffect(() => () => void (urlRef.current && URL.revokeObjectURL(urlRef.current)), []);

  const nome = fileName?.trim() || null;
  const rotulo = nome ?? (tipo === "document" ? mediaFileLabel(mime, storagePath) : t(ROTULOS[tipo]));
  const detalhe = `${t(ROTULOS[tipo])} · ${formatBytes(sizeBytes)}`;

  async function baixar() {
    setEstado("baixando");
    try {
      const res = await fetch(src ?? mediaSrc(messageId));
      if (!res.ok) throw new Error(String(res.status));
      const blob = await res.blob();
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      urlRef.current = URL.createObjectURL(blob);
      if (tipo === "document") {
        const a = document.createElement("a");
        a.href = urlRef.current;
        a.download = nome ?? `anexo.${extFromMime(mime ?? "")}`;
        a.click();
      } else {
        setUrl(urlRef.current);
      }
      setEstado("parado");
    } catch {
      setEstado("erro");
    }
  }

  const semBotao = acimaDoLimite || indisponivel;

  return (
    <div className="flex w-64 max-w-full flex-col gap-1">
      {url && tipo === "video" ? (
        <video src={url} controls className="w-full rounded-lg bg-black/5" />
      ) : url ? (
        <button
          type="button"
          aria-label={t("Ampliar imagem")}
          onClick={() => setAmpliada(true)}
          className="block cursor-zoom-in overflow-hidden rounded-lg focus-visible:outline-2 focus-visible:outline-ring"
        >
          <img
            src={url}
            alt={t(ROTULOS[tipo])}
            className={tipo === "sticker" ? "h-40 w-40 object-contain" : "w-full object-cover"}
          />
        </button>
      ) : (
        <div
          className={cn(
            "flex items-center gap-3 rounded-lg p-2",
            isOutbound ? "bg-primary-foreground/10" : "bg-background/60",
          )}
        >
          <span
            className={cn(
              "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg",
              isOutbound ? "bg-primary-foreground/20" : "bg-accent-soft text-accent-text",
            )}
          >
            {tipo === "image" || tipo === "sticker" ? (
              <ImageIcon size={20} weight="duotone" aria-hidden />
            ) : (
              <FileText size={20} weight="duotone" aria-hidden />
            )}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium" title={rotulo}>
              {rotulo}
            </span>
            <span className="block text-xs opacity-70">{detalhe}</span>
          </span>
        </div>
      )}

      {semBotao ? (
        <p className="text-xs opacity-70">
          {acimaDoLimite ? t(AVISO_MIDIA_ACIMA_DO_LIMITE) : t("Mídia indisponível")}
        </p>
      ) : !url ? (
        <button
          type="button"
          onClick={baixar}
          disabled={estado === "baixando"}
          aria-label={`${t("Baixar")} ${rotulo} (${formatBytes(sizeBytes)})`}
          className="inline-flex min-h-11 items-center gap-2 self-start text-xs font-medium underline-offset-2 hover:underline disabled:opacity-60 lg:min-h-8"
        >
          <DownloadSimple size={16} aria-hidden />
          {estado === "baixando" ? t("Baixando…") : estado === "erro" ? t("Tentar de novo") : t("Baixar")}
        </button>
      ) : null}
      {estado === "erro" ? <p role="alert" className="text-xs">{t("Não consegui baixar o arquivo.")}</p> : null}
      {naoLida !== null && naoLida !== undefined && !acimaDoLimite ? (
        <p className="text-xs opacity-70">
          {t("A IA não conseguiu ler este arquivo:")} {naoLida}
        </p>
      ) : null}

      {url && tipo !== "video" ? (
        <Dialog open={ampliada} onOpenChange={setAmpliada}>
          <DialogContent className="max-w-4xl border-none bg-transparent p-0 shadow-none">
            <DialogTitle className="sr-only">{t(ROTULOS[tipo])}</DialogTitle>
            <img src={url} alt={t(ROTULOS[tipo])} className="max-h-[85vh] w-full rounded-lg object-contain" />
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}
