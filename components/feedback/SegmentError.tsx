"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";
import { useT } from "@/hooks/i18n/useT";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { LINK_DE_SUPORTE } from "@/lib/branding";
import { ehErroDeVersaoAntiga, podeRecarregarPorVersaoAntiga } from "@/lib/ui/versao-antiga";

export interface SegmentErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
  segment?: string;
}

export function SegmentError({ error, reset, segment }: SegmentErrorProps) {
  const t = useT();

  useEffect(() => {
    Sentry.captureException(error, {
      tags: segment ? { segment } : undefined,
    });
    if (podeRecarregarPorVersaoAntiga(error)) window.location.reload();
  }, [error, segment]);

  return (
    <main className="flex min-h-[60vh] items-center justify-center p-8">
      <Card className="w-full max-w-md p-8 text-center">
        <h1 className="text-xl font-semibold">{t("Algo deu errado")}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {t("Tente novamente em instantes. Se persistir, fale com a equipe Estallo.")}
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <Button asChild variant="outline">
            <a href={LINK_DE_SUPORTE}>{t("Falar com a equipe Estallo")}</a>
          </Button>
          <Button type="button" onClick={() => (ehErroDeVersaoAntiga(error) ? window.location.reload() : reset())}>
            {t("Tentar de novo")}
          </Button>
        </div>
      </Card>
    </main>
  );
}
