"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { createContext, useContext, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useT } from "@/hooks/i18n/useT";
import { abaDaTela, CENTRAL_HREF } from "@/lib/navigation/catalogo";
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
 * Uma página de ajuste tem o caminho de volta, título, seções nomeadas e a MESMA
 * largura das vizinhas. Quem abre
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

export interface PaginaAcima {
  href: string;
  /** Já traduzido por quem chama. */
  rotulo: string;
}

/** O caminho de volta: a central, na aba de onde a tela saiu, e a página acima, se houver. */
export function CaminhoDeVolta({ acima }: { acima?: PaginaAcima }) {
  const t = useT();
  const pathname = usePathname();
  const aba = abaDaTela(acima?.href ?? pathname ?? "")?.id;
  const classe = "inline-flex min-h-6 items-center gap-1 hover:text-foreground";
  return (
    <nav
      aria-label={t("Caminho")}
      className="mb-2 flex flex-wrap items-center gap-x-1.5 text-[13px] font-medium text-muted-foreground"
    >
      <Link
        href={aba && aba !== "geral" ? `${CENTRAL_HREF}?aba=${aba}` : CENTRAL_HREF}
        className={classe}
      >
        <CaretLeft size={14} aria-hidden />
        {t("Configurações")}
      </Link>
      {acima && (
        <>
          <span aria-hidden>›</span>
          <Link href={acima.href} className={classe}>
            {acima.rotulo}
          </Link>
        </>
      )}
    </nav>
  );
}

export function PaginaDeConfiguracao({
  titulo,
  descricao,
  secoes = [],
  acao,
  acima,
  larga = false,
  children,
}: {
  titulo: string;
  descricao: ReactNode;
  /** Sem seções, a página é uma coluna só. */
  secoes?: readonly SecaoDaPagina[];
  acao?: ReactNode;
  /** Página filha (ex.: Convidar, dentro de Equipe). */
  acima?: PaginaAcima;
  /** Tabela, painel ou duas colunas: usa a largura toda. Formulário e lista curta, não. */
  larga?: boolean;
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
      data-margem-estavel={larga ? undefined : ""}
      className={cn(
        "flex w-full flex-col gap-6",
        // `h-full` deixa uma tela de duas colunas rolar por dentro.
        larga ? "h-full" : "mx-auto max-w-[1040px] pb-10",
      )}
    >
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <CaminhoDeVolta acima={acima} />
          <h1 className="es-page-title">{titulo}</h1>
          <div className="mt-1 max-w-[62ch] text-sm text-muted-foreground">{descricao}</div>
        </div>
        {acao && <div className="flex shrink-0 flex-wrap gap-2">{acao}</div>}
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
      ) : larga ? (
        children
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
