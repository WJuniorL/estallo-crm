"use client";
import Link from "next/link";

import { IconeOtisComExpressao } from "@/components/otis/IconeOtis";
import { useAuth } from "@/hooks/auth/AuthProvider";
import { useT } from "@/hooks/i18n/useT";
import { useTagDeIdioma } from "@/hooks/i18n/useLocaleDeData";
import { useSaldoDeCoins } from "@/hooks/otis/useSaldoDeCoins";
import { roleAtLeast } from "@/lib/auth/types";
import { destinosDaInterface } from "@/lib/navigation/interface";
import { estadoDoSaldo, type EstadoDoSaldo } from "@/lib/otis/estado-do-saldo";

const ESTILO: Record<EstadoDoSaldo, string> = {
  normal: "border-border text-foreground hover:bg-muted",
  baixo: "border-warning-fg/40 bg-warning-bg text-warning-fg hover:bg-warning-bg/80",
  zerado: "border-error-fg/40 bg-error-bg text-error-fg hover:bg-error-bg/80",
};

/**
 * O saldo de Otis Coins no topo de `/app`: quem administra vê quanto resta sem
 * abrir Uso de IA. Clique leva à tela de uso; zerado, ao bloco de recarga (que
 * só o administrador usa). Gerente ou acima, e só onde a tela de uso é visível.
 */
export function SaldoDeCoins() {
  const { user, activeOrg } = useAuth();
  if (!activeOrg || !roleAtLeast(activeOrg.role, "manager")) return null;
  if (
    !destinosDaInterface(
      activeOrg.interface_settings,
      user.is_platform_admin && !user.support,
      activeOrg.role ?? null,
    ).some((d) => d.href === "/app/ai/usage")
  )
    return null;
  return <ChipDoSaldo admin={roleAtLeast(activeOrg.role, "admin")} />;
}

function ChipDoSaldo({ admin }: { admin: boolean }) {
  const t = useT();
  const tag = useTagDeIdioma();
  const { data } = useSaldoDeCoins(true);
  if (!data) return null;

  const estado = estadoDoSaldo(data.total, data.franquia_concedida);
  const numero = data.total.toLocaleString(tag);
  const recarregar = estado === "zerado" && admin;
  const rotulo =
    estado === "zerado"
      ? t("Seus Otis Coins acabaram")
      : estado === "baixo"
        ? t("Seus Otis Coins estão acabando")
        : t("Saldo de OC");

  return (
    <Link
      href={recarregar ? "/app/ai/usage#recarga" : "/app/ai/usage"}
      aria-label={`${rotulo}: ${numero} OC. ${recarregar ? t("Recarregar OC") : t("Abrir Uso de IA")}`}
      title={rotulo}
      data-testid="saldo-de-coins"
      data-estado={estado}
      className={`inline-flex h-11 items-center gap-1.5 rounded-md border px-2 text-sm font-medium transition-colors lg:h-9 ${ESTILO[estado]}`}
    >
      <IconeOtisComExpressao size={20} semCoins={estado === "zerado"} />
      <span className="tabular-nums">{numero} OC</span>
      {recarregar ? <span className="hidden font-semibold underline sm:inline">· {t("Recarregar")}</span> : null}
    </Link>
  );
}
