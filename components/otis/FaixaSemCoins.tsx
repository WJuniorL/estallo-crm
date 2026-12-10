"use client";

import Link from "next/link";

import { useT } from "@/hooks/i18n/useT";

/** No topo de `/app` enquanto o saldo não cobre um atendimento e o bloqueio está ligado. */
export function FaixaSemCoins({ admin }: { admin: boolean }) {
  const t = useT();
  return (
    <div role="alert" className="flex flex-wrap items-center justify-center gap-3 border-b border-error-fg/30 bg-error-bg px-4 py-2 text-sm text-error-fg">
      <span>{t("Seus Otis Coins acabaram: o atendimento automático está parado.")}</span>
      {admin ? (
        <Link href="/app/ai/usage#recarga" className="font-semibold underline">
          {t("Recarregar Otis Coins")}
        </Link>
      ) : (
        <span>{t("Peça ao administrador para recarregar os Otis Coins.")}</span>
      )}
    </div>
  );
}
