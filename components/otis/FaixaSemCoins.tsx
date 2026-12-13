"use client";

import Image from "next/image";
import Link from "next/link";

import { useT } from "@/hooks/i18n/useT";
import { IMAGEM_DO_OTIS_TRISTE } from "./IconeOtis";

/** No topo de `/app` enquanto o saldo não cobre um atendimento e o bloqueio está ligado. */
export function FaixaSemCoins({ admin }: { admin: boolean }) {
  const t = useT();
  return (
    <div role="alert" className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-error-fg/30 bg-error-bg px-4 py-2 text-sm text-error-fg">
      <div className="flex min-w-0 items-center gap-2">
        <Image
          src={IMAGEM_DO_OTIS_TRISTE}
          alt=""
          width={83}
          height={96}
          className="size-6 shrink-0 object-contain"
          unoptimized
        />
        <span>{t("Seus Otis Coins acabaram: o atendimento automático está parado.")}</span>
      </div>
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
