"use client";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useT } from "@/hooks/i18n/useT";

/** O aviso de ausência por inatividade: fica na tela até a pessoa escolher. */
export function AvisoDeAusencia({
  aberto,
  onVoltar,
  onContinuar,
}: {
  aberto: boolean;
  onVoltar: () => void;
  onContinuar: () => void;
}) {
  const t = useT();
  return (
    <AlertDialog open={aberto}>
      <AlertDialogContent onEscapeKeyDown={(e) => e.preventDefault()} data-testid="aviso-de-ausencia">
        <AlertDialogHeader>
          <AlertDialogTitle>{t("Você ficou ausente")}</AlertDialogTitle>
          <AlertDialogDescription>
            {t("Passaram 30 minutos sem atividade sua, e você deixou de receber conversas novas.")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={onContinuar}>{t("Continuar ausente")}</AlertDialogCancel>
          <AlertDialogAction onClick={onVoltar}>{t("Voltar a ficar online")}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
