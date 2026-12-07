"use client";
import { ROTULO_DA_PRESENCA, type StatusDePresenca } from "@/lib/atendimento/presenca";
import { useT } from "@/hooks/i18n/useT";
import { cn } from "@/lib/utils";

/** Cor de cada status — a mesma em todos os módulos. */
export const COR_DA_PRESENCA: Record<StatusDePresenca, string> = {
  online: "bg-success",
  ausente: "bg-warning",
  offline: "bg-border-strong",
};

/** A bolinha de presença, com o rótulo para leitor de tela. */
export function PontoDePresenca({
  status,
  className,
}: {
  status: StatusDePresenca;
  className?: string;
}) {
  const t = useT();
  return (
    <span
      role="img"
      aria-label={t(ROTULO_DA_PRESENCA[status])}
      title={t(ROTULO_DA_PRESENCA[status])}
      data-presenca={status}
      className={cn("inline-block h-2.5 w-2.5 shrink-0 rounded-full", COR_DA_PRESENCA[status], className)}
    />
  );
}
