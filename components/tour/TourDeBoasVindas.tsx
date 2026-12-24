"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";

import { concluirTour } from "@/app/actions/shell/concluirTour";
import { IconeOtis } from "@/components/otis/IconeOtis";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/auth/AuthProvider";
import { useT } from "@/hooks/i18n/useT";
import { useRouter } from "@/hooks/navegacao/useRouter";
import { sidebarGroups } from "@/lib/navigation/registry";
import { EVENTO_ABRIR_TOUR, PASSOS_DO_TOUR, type PassoDoTour } from "@/lib/tour/passos";
import { X } from "@/lib/ui/icons";
import { cn } from "@/lib/utils";

const FOLGA = 6;
const LARGURA_DO_CARTAO = 384;

interface Caixa {
  top: number;
  left: number;
  width: number;
  height: number;
}

/** O alvo VISÍVEL do passo: o mesmo link existe na lateral, na barra do celular e na gaveta. */
function medir(passo: PassoDoTour): Caixa | null {
  const seletor = passo.alvo ?? (passo.href ? `nav a[href="${passo.href}"]` : null);
  if (!seletor) return null;
  for (const el of document.querySelectorAll(seletor)) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && r.top >= 0 && r.bottom <= window.innerHeight) {
      return { top: r.top, left: r.left, width: r.width, height: r.height };
    }
  }
  return null;
}

/** Ao lado do alvo quando cabe; senão, centro no computador e rodapé no celular. */
function posicaoDoCartao(c: Caixa | null): CSSProperties | undefined {
  if (!c || window.innerWidth < 768) return undefined;
  const cabeNaDireita = c.left + c.width + LARGURA_DO_CARTAO + 40 < window.innerWidth;
  const horizontal = cabeNaDireita
    ? { left: c.left + c.width + 20 }
    : { right: window.innerWidth - c.left + 20 };
  const vertical =
    c.top < window.innerHeight / 2
      ? { top: Math.max(16, c.top) }
      : { bottom: Math.max(16, window.innerHeight - c.top - c.height) };
  return { ...horizontal, ...vertical };
}

/**
 * O tour de boas-vindas do teste grátis. Abre sozinho uma vez (`abrirAoEntrar`,
 * decidido no layout) e, depois, pelo menu da pessoa. Cada passo leva à tela de
 * verdade e destaca por onde se chega nela.
 */
export function TourDeBoasVindas({ abrirAoEntrar }: { abrirAoEntrar: boolean }) {
  const t = useT();
  const router = useRouter();
  const pathname = usePathname();
  const { user, activeOrg } = useAuth();
  const [indice, setIndice] = useState<number | null>(abrirAoEntrar ? 0 : null);
  const [caixa, setCaixa] = useState<Caixa | null>(null);

  const passos = useMemo(() => {
    const noMenu = new Set(
      sidebarGroups(
        user.is_platform_admin && !user.support,
        activeOrg?.role ?? null,
        activeOrg?.interface_settings,
        activeOrg?.modulos_ligados ?? [],
        activeOrg?.capacidades_ligadas ?? [],
      ).flatMap((g) => g.items.map((i) => i.href)),
    );
    return PASSOS_DO_TOUR.filter((p) => !p.href || noMenu.has(p.href));
  }, [user, activeOrg]);

  const passo = indice === null ? null : (passos[indice] ?? null);

  useEffect(() => {
    const abrir = () => setIndice(0);
    window.addEventListener(EVENTO_ABRIR_TOUR, abrir);
    return () => window.removeEventListener(EVENTO_ABRIR_TOUR, abrir);
  }, []);

  // Mede depois da pintura: a troca de tela pode mexer no menu.
  useEffect(() => {
    if (!passo) return;
    const atualizar = () => setCaixa(medir(passo));
    const quadro = requestAnimationFrame(atualizar);
    window.addEventListener("resize", atualizar);
    return () => {
      cancelAnimationFrame(quadro);
      window.removeEventListener("resize", atualizar);
    };
  }, [passo, pathname]);

  const irPara = useCallback(
    (novo: number) => {
      const destino = passos[novo];
      if (!destino) return;
      setIndice(novo);
      if (destino.href && destino.href !== window.location.pathname) router.push(destino.href);
    },
    [passos, router],
  );

  const fechar = useCallback(() => {
    setIndice(null);
    setCaixa(null);
    void concluirTour().catch(() => {});
  }, []);

  if (!passo || indice === null) return null;

  const primeiro = indice === 0;
  const ultimo = indice === passos.length - 1;
  const doOtis = primeiro || ultimo || passo.id === "otis";

  return (
    <DialogPrimitive.Root open onOpenChange={(aberto) => !aberto && fechar()}>
      <DialogPrimitive.Portal>
        {caixa ? (
          <div
            aria-hidden
            data-tour-destaque
            className="pointer-events-none fixed z-[70] rounded-xl outline-2 outline-offset-2 outline-white transition-[top,left,width,height] duration-base ease-out motion-reduce:transition-none"
            style={{
              top: caixa.top - FOLGA,
              left: caixa.left - FOLGA,
              width: caixa.width + FOLGA * 2,
              height: caixa.height + FOLGA * 2,
              boxShadow: "0 0 0 200vmax rgb(1 0 15 / 0.45)",
            }}
          />
        ) : (
          <div aria-hidden className="fixed inset-0 z-[70] bg-[rgb(1_0_15/0.55)]" />
        )}
        <DialogPrimitive.Content
          data-testid="tour-de-boas-vindas"
          // Clique fora não encerra: quem está conhecendo o sistema clica em tudo.
          onInteractOutside={(e) => e.preventDefault()}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight" && !ultimo) irPara(indice + 1);
            if (e.key === "ArrowLeft" && !primeiro) irPara(indice - 1);
          }}
          style={posicaoDoCartao(caixa)}
          className={cn(
            "fixed z-[71] flex w-[calc(100vw-2rem)] max-w-96 flex-col gap-4 rounded-xl border border-border bg-surface p-5 text-text shadow-(--ui-raised-shadow) focus:outline-hidden",
            caixa
              ? "max-md:inset-x-4 max-md:bottom-[calc(5rem+env(safe-area-inset-bottom,0px))]"
              : "top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2",
          )}
        >
          <div className="flex items-start gap-3">
            {doOtis && (
              <IconeOtis size={52} className="size-13 shrink-0 object-contain" />
            )}
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-text-muted">
                {t("Passo {n} de {total}")
                  .replace("{n}", String(indice + 1))
                  .replace("{total}", String(passos.length))}
              </p>
              <DialogPrimitive.Title className="mt-1 font-display text-lg leading-tight font-semibold">
                {t(passo.titulo)}
              </DialogPrimitive.Title>
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="-mt-2 -mr-2"
              aria-label={t("Pular tour")}
              onClick={fechar}
            >
              <X aria-hidden />
            </Button>
          </div>
          <DialogPrimitive.Description className="text-sm leading-relaxed text-text-muted">
            {t(passo.texto)}
          </DialogPrimitive.Description>
          <div aria-hidden className="h-1 overflow-hidden rounded-full bg-surface-elevated">
            <div
              className="h-full rounded-full bg-accent transition-[width] duration-base ease-out motion-reduce:transition-none"
              style={{ width: `${((indice + 1) / passos.length) * 100}%` }}
            />
          </div>
          <div className="flex items-center justify-between gap-2">
            {primeiro ? (
              <Button variant="ghost" onClick={fechar}>
                {t("Agora não")}
              </Button>
            ) : (
              <Button variant="secondary" onClick={() => irPara(indice - 1)}>
                {t("Voltar")}
              </Button>
            )}
            {ultimo ? (
              <Button
                onClick={() => {
                  fechar();
                  router.push("/app/connections");
                }}
              >
                {t("Conectar meu WhatsApp")}
              </Button>
            ) : (
              <Button onClick={() => irPara(indice + 1)}>
                {t(primeiro ? "Começar o tour" : "Próximo")}
              </Button>
            )}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
