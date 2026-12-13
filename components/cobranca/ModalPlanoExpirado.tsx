"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useT } from "@/hooks/i18n/useT";
import { CAMINHO_DA_RENOVACAO, EVENTO_PLANO_EXPIRADO, MENSAGEM_PLANO_EXPIRADO, TITULO_PLANO_EXPIRADO } from "@/lib/cobranca/plano-expirado";

export function ModalPlanoExpirado({ somenteLeitura, abrirAoEntrar = false }: { somenteLeitura: boolean; abrirAoEntrar?: boolean }) {
  const t = useT();
  const [aberto, setAberto] = useState(abrirAoEntrar);

  useEffect(() => {
    if (abrirAoEntrar) return;
    const abrir = () => setAberto(true);
    window.addEventListener(EVENTO_PLANO_EXPIRADO, abrir);
    return () => window.removeEventListener(EVENTO_PLANO_EXPIRADO, abrir);
  }, [abrirAoEntrar]);

  return (
    <>
      {somenteLeitura && (
        <div role="status" className="flex flex-wrap items-center justify-center gap-3 border-b border-error-fg/30 bg-error-bg px-4 py-2 text-sm text-error-fg">
          <span>{t("O plano venceu. A empresa está em modo somente leitura.")}</span>
          <Link href={CAMINHO_DA_RENOVACAO} className="font-semibold underline">
            {t("Renovar ou contratar um plano")}
          </Link>
        </div>
      )}
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t(TITULO_PLANO_EXPIRADO)}</DialogTitle>
            <DialogDescription>{t(MENSAGEM_PLANO_EXPIRADO)}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button asChild>
              <Link href={CAMINHO_DA_RENOVACAO} onClick={() => setAberto(false)}>
                {t("Renovar ou contratar um plano")}
              </Link>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
