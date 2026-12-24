"use client";
import { useState, useTransition } from "react";
import { useActiveOrg, useUser, useAuth } from "@/hooks/auth/AuthProvider";
import { useMudarPresenca, usePresencaDaEquipe } from "@/hooks/atendimento/usePresenca";
import { PontoDePresenca } from "@/components/presenca/PontoDePresenca";
import { HistoricoDePresenca } from "@/components/presenca/HistoricoDePresenca";
import { ROTULO_DA_PRESENCA, STATUS_DE_PRESENCA, type StatusDePresenca } from "@/lib/atendimento/presenca";
import { roleAtLeast } from "@/lib/auth/types";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { SeletorDeIdioma } from "@/components/shell/SeletorDeIdioma";
import { useT } from "@/hooks/i18n/useT";
import Link from "next/link";
import { EVENTO_ABRIR_TOUR } from "@/lib/tour/passos";
import { Clock, Compass, SignOut, ShieldCheck } from "@/lib/ui/icons";

function initials(name: string | null, email: string): string {
  if (name && name.trim()) {
    return name.trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join("").toUpperCase();
  }
  return email.slice(0, 2).toUpperCase();
}

export function UserMenu() {
  const t = useT();
  const user = useUser();
  const { signOut } = useAuth();
  const [isPending, startTransition] = useTransition();
  const org = useActiveOrg();
  // Presença é de quem atende (agent+) — o mesmo corte do sinal na casca.
  const atende = !!org && roleAtLeast(org.role, "agent");
  const presencas = usePresencaDaEquipe(atende);
  const mudar = useMudarPresenca();
  const [historico, setHistorico] = useState(false);
  const minhaPresenca: StatusDePresenca | null = atende ? (presencas.data?.get(user.id) ?? "offline") : null;

  return (
    <div className="flex items-center gap-2">
      <SeletorDeIdioma />
      <ThemeToggle />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="relative rounded-full" aria-label={t("Menu do usuário")}>
            <Avatar className="h-8 w-8">
              {user.avatar_url && <AvatarImage src={user.avatar_url} alt="" />}
              <AvatarFallback>{initials(user.full_name, user.email)}</AvatarFallback>
            </Avatar>
            {minhaPresenca ? (
              <PontoDePresenca
                status={minhaPresenca}
                className="absolute bottom-0 right-0 ring-2 ring-background"
              />
            ) : null}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-[220px]">
          <DropdownMenuLabel>
            <div className="flex flex-col">
              <span className="text-sm font-medium">{user.full_name ?? user.email}</span>
              <span className="truncate text-xs text-muted-foreground">{user.email}</span>
            </div>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          {minhaPresenca ? (
            <>
              <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
                {t("Minha presença")}
              </DropdownMenuLabel>
              <DropdownMenuRadioGroup
                value={minhaPresenca}
                onValueChange={(v) =>
                  mudar.mutate({ status: v as StatusDePresenca, motivo: "manual" })
                }
              >
                {STATUS_DE_PRESENCA.map((s) => (
                  <DropdownMenuRadioItem
                    key={s}
                    value={s}
                    disabled={mudar.isPending}
                    data-testid={`presenca-opcao-${s}`}
                  >
                    <PontoDePresenca status={s} className="mr-2" />
                    {t(ROTULO_DA_PRESENCA[s])}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
              <DropdownMenuItem onSelect={() => setHistorico(true)} data-testid="presenca-historico">
                <Clock size={16} className="mr-2" aria-hidden />
                {t("Histórico de sessões")}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          ) : null}
          {/*
            A PORTA DO MODO ADMINISTRADOR.

            Até aqui só se chegava ao painel da instalação digitando /admin na
            barra de endereços, ou por um item chamado "Gerenciar organizações"
            escondido no seletor de organização — que leva a UMA tela do painel e
            não anuncia que existe um painel.

            Ela não entra em `lib/navigation/registry.ts` de propósito: aquele
            registro descreve a navegação do TENANT (`app/app/**`), e o teste de
            completude varre só aquela raiz — uma entrada para /admin reprovaria
            o CI como link morto. Além disso o registro não sabe expressar "só o
            dono do servidor": o campo `platform` que existe lá é um atalho que
            ABRE tudo para quem é dono, não um cadeado que restringe aos outros.
            Mesmo precedente de `VersionFooter`: porta bespoke, gate próprio.

            O rótulo diz MODO, não "admin": para quem instalou o sistema, o que
            ele quer não é "uma área chamada admin", é "ir para onde eu mexo no
            servidor" — e o subtítulo diz de que servidor se trata.
          */}
          {user.is_platform_admin && (
            <>
              <DropdownMenuItem asChild>
                <Link href="/admin" data-testid="porta-modo-administrador">
                  <ShieldCheck size={16} className="mr-2" aria-hidden />
                  <span className="flex flex-col">
                    <span>{t("Modo administrador")}</span>
                    <span className="text-xs text-muted-foreground">
                      {t("Configurar este servidor")}
                    </span>
                  </span>
                </Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          )}
          <DropdownMenuItem onSelect={() => window.dispatchEvent(new Event(EVENTO_ABRIR_TOUR))} data-testid="rever-tour">
            <Compass size={16} className="mr-2" aria-hidden />
            {t("Rever o tour")}
          </DropdownMenuItem>
          <DropdownMenuItem disabled={isPending} onClick={() => startTransition(async () => { await signOut(); })}>
            <SignOut size={16} className="mr-2" aria-hidden />
            {t("Sair")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {historico ? (
        <HistoricoDePresenca userId={user.id} nome={user.full_name ?? user.email} onClose={() => setHistorico(false)} />
      ) : null}
    </div>
  );
}
