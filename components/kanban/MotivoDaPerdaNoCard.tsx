"use client";
import { useT } from "@/hooks/i18n/useT";
import { ROTULO_DO_MOTIVO_CANONICO } from "@/lib/schemas/leads";
import { cn } from "@/lib/utils";

/**
 * Por que o negócio se perdeu — só na etapa de perda e só com motivo gravado.
 * Serve ao card do quadro, ao topo do dossiê e aos "Leads recentes" do Inbox.
 * Canônico vira o rótulo traduzido; motivo próprio do funil é dado e sai como está
 * (a mesma régua do filtro "Motivo" do `FilterBar`).
 */
export function MotivoDaPerdaNoCard({
  etapaDePerda,
  motivo,
  className = "truncate",
}: {
  etapaDePerda: boolean;
  motivo: string | null | undefined;
  /** O quadro corta em uma linha; onde há espaço, o motivo aparece inteiro. */
  className?: string;
}) {
  const t = useT();
  const limpo = motivo?.trim();
  if (!etapaDePerda || !limpo) return null;
  return (
    <p className={cn("mt-1.5 text-xs text-text-muted", className)} data-testid="card-motivo-da-perda">
      {t("Motivo da perda")}:{" "}
      <span className="font-medium text-text">
        {Object.hasOwn(ROTULO_DO_MOTIVO_CANONICO, limpo)
          ? // Acesso por índice DENTRO do t(): o gate de i18n confere cada rótulo da tabela.
            t(ROTULO_DO_MOTIVO_CANONICO[limpo as keyof typeof ROTULO_DO_MOTIVO_CANONICO])
          : limpo}
      </span>
    </p>
  );
}
