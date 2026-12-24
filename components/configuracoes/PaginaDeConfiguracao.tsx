"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { createContext, useContext, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useT } from "@/hooks/i18n/useT";
import {
  Buildings,
  CaretLeft,
  Globe,
  MapPin,
  PencilSimple,
  Phone,
  PuzzlePiece,
  Robot,
  ShieldCheck,
  SidebarSimple,
  UsersThree,
  Warning,
} from "@/lib/ui/icons";
import { cn } from "@/lib/utils";

/**
 * A moldura das páginas de Configurações (`docs/design-system/28-paginas-de-configuracao.md`).
 *
 * Uma página de ajuste tem título, seções nomeadas e uma coluna estreita. Quem abre
 * vê UMA seção por vez, escolhida no índice ao lado, em vez de uma pilha de cartões.
 * As seções escondidas continuam montadas: o que foi digitado numa não se perde ao
 * visitar a outra, e um formulário pode atravessar várias.
 */
const ICONES = {
  assinatura: PencilSimple,
  distribuicao: UsersThree,
  empresa: Buildings,
  ia: Robot,
  mapas: MapPin,
  menu: SidebarSimple,
  modulos: PuzzlePiece,
  numeros: Phone,
  perigo: Warning,
  privacidade: ShieldCheck,
  regiao: Globe,
} as const;

export interface SecaoDaPagina {
  id: string;
  rotulo: string;
  icone: keyof typeof ICONES;
}

const SecaoAtiva = createContext<{ ativa: string; abrir: (id: string) => void } | null>(null);

/** No celular o índice rola para o lado: a seção aberta não pode nascer cortada. */
const trazerParaVista = (botao: HTMLButtonElement | null) =>
  botao?.scrollIntoView?.({ block: "nearest", inline: "center" });

export function PaginaDeConfiguracao({
  titulo,
  descricao,
  secoes = [],
  acao,
  children,
}: {
  titulo: string;
  descricao: string;
  /** Sem seções, a página é uma coluna só. */
  secoes?: readonly SecaoDaPagina[];
  acao?: ReactNode;
  children: ReactNode;
}) {
  const t = useT();
  const daUrl = useSearchParams().get("secao");
  // Estado LOCAL, como na central: trocar de seção não pode esperar o servidor.
  const [escolhida, setEscolhida] = useState(daUrl);
  const [urlVista, setUrlVista] = useState(daUrl);
  if (urlVista !== daUrl) {
    setUrlVista(daUrl);
    setEscolhida(daUrl);
  }
  const ativa = secoes.find((s) => s.id === escolhida)?.id ?? secoes[0]?.id;

  const abrir = (id: string) => {
    setEscolhida(id);
    window.history.replaceState(null, "", `${window.location.pathname}?secao=${id}`);
  };

  return (
    <div
      className={cn(
        "mx-auto flex w-full flex-col gap-6 pb-10",
        ativa ? "max-w-[1040px]" : "max-w-[760px]",
      )}
    >
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <Link
            href="/app/settings"
            className="mb-2 inline-flex min-h-6 items-center gap-1 text-[13px] font-medium text-muted-foreground hover:text-foreground"
          >
            <CaretLeft size={14} aria-hidden />
            {t("Configurações")}
          </Link>
          <h1 className="es-page-title">{titulo}</h1>
          <p className="mt-1 max-w-[62ch] text-sm text-muted-foreground">{descricao}</p>
        </div>
        {acao}
      </header>

      {ativa ? (
        <div className="grid items-start gap-5 md:grid-cols-[208px_minmax(0,1fr)] md:gap-8">
          <nav
            aria-label={t("Seções desta página")}
            className="-mx-1 flex gap-1 overflow-x-auto border-b px-1 pb-2 md:sticky md:top-0 md:mx-0 md:flex-col md:overflow-visible md:border-0 md:p-0"
          >
            {secoes.map((s) => {
              const Icone = ICONES[s.icone];
              const atual = s.id === ativa;
              return (
                <button
                  key={s.id}
                  ref={atual ? trazerParaVista : undefined}
                  type="button"
                  aria-current={atual ? "true" : undefined}
                  onClick={() => abrir(s.id)}
                  className={cn(
                    "flex min-h-10 shrink-0 items-center gap-2.5 rounded-[10px] px-3 text-left text-sm whitespace-nowrap transition-colors md:whitespace-normal",
                    atual
                      ? "bg-(--color-accent-soft) font-semibold text-accent-text"
                      : "text-muted-foreground hover:bg-surface-elevated hover:text-foreground",
                  )}
                >
                  <Icone size={18} aria-hidden className="shrink-0" />
                  {t(s.rotulo)}
                </button>
              );
            })}
          </nav>
          <div className="flex min-w-0 flex-col gap-8">
            <SecaoAtiva.Provider value={{ ativa, abrir }}>{children}</SecaoAtiva.Provider>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-8">{children}</div>
      )}
    </div>
  );
}

/**
 * Só aparece quando uma destas seções está aberta. Fora da página (o mesmo
 * formulário num diálogo, ou num teste) está sempre visível.
 */
export function NaSecao({
  id,
  children,
  className,
}: {
  id: string | readonly string[];
  children: ReactNode;
  className?: string;
}) {
  const pagina = useContext(SecaoAtiva);
  const ids = typeof id === "string" ? [id] : id;
  const escondida = pagina !== null && !ids.includes(pagina.ativa);
  return (
    <div
      hidden={escondida}
      // Campo inválido numa seção fechada: o navegador recusa o envio e não tem onde
      // mostrar o porquê. Abrir a seção é o que dá um lugar para o aviso aparecer.
      onInvalidCapture={escondida ? () => pagina.abrir(ids[0]!) : undefined}
    >
      <div className={cn("flex flex-col gap-8", className)}>{children}</div>
    </div>
  );
}

/** Um grupo de ajustes: título, uma frase e o painel com as linhas. */
export function Grupo({
  titulo,
  descricao,
  acao,
  children,
  ...resto
}: {
  titulo: string;
  descricao?: ReactNode;
  acao?: ReactNode;
  children: ReactNode;
  "data-testid"?: string;
}) {
  return (
    <section aria-label={titulo} {...resto}>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-base font-semibold">{titulo}</h2>
          {descricao && (
            <p className="mt-1 max-w-[68ch] text-[13px] leading-5 text-muted-foreground">
              {descricao}
            </p>
          )}
        </div>
        {acao}
      </div>
      {children}
    </section>
  );
}

/** A superfície branca que junta as linhas de um grupo. */
export function Painel({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("@container divide-y rounded-[14px] border bg-card", className)}>
      {children}
    </div>
  );
}

/** Um ajuste: o que é à esquerda, o controle à direita. Empilha quando não cabe. */
export function Linha({
  titulo,
  ajuda,
  para,
  controle = "campo",
  children,
}: {
  titulo: string;
  ajuda?: ReactNode;
  /** `id` do controle: o título vira o rótulo dele. */
  para?: string;
  /** `chave` = interruptor, na mesma linha em qualquer largura. */
  controle?: "campo" | "chave" | "largo";
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "px-5 py-4",
        controle === "chave" && "flex items-start justify-between gap-6",
        controle === "campo" &&
          "grid gap-3 @lg:grid-cols-[minmax(0,1fr)_minmax(0,300px)] @lg:items-start @lg:gap-8",
        controle === "largo" && "grid gap-3",
      )}
    >
      <div className="min-w-0">
        {para ? (
          <Label htmlFor={para} className="text-sm font-semibold">
            {titulo}
          </Label>
        ) : (
          <p className="text-sm font-semibold">{titulo}</p>
        )}
        {ajuda && (
          <div className="mt-1 max-w-[62ch] text-[13px] leading-5 text-muted-foreground">
            {ajuda}
          </div>
        )}
      </div>
      <div className={controle === "chave" ? "shrink-0 pt-0.5" : "min-w-0"}>{children}</div>
    </div>
  );
}

/** O fim de um formulário: diz se há algo por salvar e salva. */
export function Salvar({
  salvando,
  sujo,
  rotulo,
  travarLimpo = true,
}: {
  salvando: boolean;
  sujo: boolean;
  rotulo?: string;
  /** `false` deixa salvar sem ter mudado nada. */
  travarLimpo?: boolean;
}) {
  const t = useT();
  return (
    <div className="flex flex-wrap items-center justify-end gap-3">
      {sujo && (
        <span className="text-[13px] text-muted-foreground">{t("Há mudanças não salvas.")}</span>
      )}
      <Button
        type="submit"
        disabled={salvando || (travarLimpo && !sujo)}
        carregando={salvando}
        className="w-full sm:w-auto"
      >
        {salvando ? t("Salvando…") : (rotulo ?? t("Salvar"))}
      </Button>
    </div>
  );
}
