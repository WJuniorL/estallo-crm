import type { ReactNode } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/**
 * Os esqueletos de página do CRM, um por FORMATO de tela. Todo `loading.tsx` de
 * `/app` e `/admin` aponta para um deles (ou para um próprio, em `_esqueleto.tsx`).
 *
 * Por que cada página tem o seu `loading.tsx`: o Next só mostra o esqueleto do
 * segmento que MUDOU. O `app/app/loading.tsx` cobre a entrada em `/app/settings`,
 * mas não a troca de `/app/settings/tenant` para `/app/settings/billing` — ali a
 * tela antiga ficava parada até o servidor responder. Regra em
 * `docs/design-system/27-carregamento.md`; quem cobra é
 * `tests/unit/toda-pagina-tem-carregamento.test.ts`.
 */
function Moldura({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      role="status"
      aria-busy="true"
      data-margem-estavel={className?.includes("max-w-[1040px]") ? "" : undefined}
      className={cn("flex w-full flex-col gap-6", className)}
    >
      {children}
    </div>
  );
}

function Cabecalho({ acao = false }: { acao?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <Skeleton className="h-8 w-56 max-w-full" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </div>
      {acao && <Skeleton className="h-10 w-32 shrink-0" />}
    </div>
  );
}

const vezes = (n: number) => Array.from({ length: n }, (_, i) => i);

/** Lista ou tabela: título, filtros e linhas. */
export function EsqueletoDeLista() {
  return (
    <Moldura>
      <Cabecalho acao />
      <Skeleton className="h-10 w-full max-w-md" />
      <div className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-3">
        {vezes(8).map((i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    </Moldura>
  );
}

/** Configuração: título e seções com campos. */
export function EsqueletoDeFormulario() {
  return (
    <Moldura className="max-w-3xl">
      <Cabecalho />
      {vezes(2).map((s) => (
        <div key={s} className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-6">
          <Skeleton className="h-5 w-40" />
          {vezes(3).map((i) => (
            <div key={i} className="flex flex-col gap-2">
              <Skeleton className="h-3.5 w-28" />
              <Skeleton className="h-10 w-full" />
            </div>
          ))}
        </div>
      ))}
      <Skeleton className="h-10 w-32" />
    </Moldura>
  );
}

/** Página de configuração com índice de seções (`PaginaDeConfiguracao`). */
export function EsqueletoDeConfiguracao({ secoes = 4 }: { secoes?: number }) {
  return (
    <Moldura className="mx-auto max-w-[1040px]">
      <Cabecalho />
      <div
        className={cn("grid gap-5 md:gap-8", secoes > 0 && "md:grid-cols-[208px_minmax(0,1fr)]")}
      >
        {secoes > 0 && (
          <div className="flex gap-1 overflow-hidden md:flex-col">
            {vezes(secoes).map((i) => (
              <Skeleton key={i} className="h-10 w-32 shrink-0 md:w-full" />
            ))}
          </div>
        )}
        <div className="flex flex-col gap-3">
          <Skeleton className="h-5 w-40" />
          <div className="divide-y rounded-[14px] border bg-card">
            {vezes(4).map((i) => (
              <div key={i} className="flex items-center justify-between gap-6 px-5 py-4">
                <Skeleton className="h-4 w-40 max-w-full" />
                <Skeleton className="h-10 w-1/3" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </Moldura>
  );
}

/** A mesma página em coluna única, sem índice de seções. */
export function EsqueletoDeConfiguracaoSimples() {
  return <EsqueletoDeConfiguracao secoes={0} />;
}

/** Grade de cartões (agentes, conexões, central de configurações). */
export function EsqueletoDeCartoes() {
  return (
    <Moldura>
      <Cabecalho acao />
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {vezes(6).map((i) => (
          <Skeleton key={i} className="h-44 w-full" />
        ))}
      </div>
    </Moldura>
  );
}

/** Ficha ou editor de um registro: título, abas e duas colunas. */
export function EsqueletoDeDetalhe() {
  return (
    <Moldura>
      <Cabecalho acao />
      <div className="flex gap-6">
        {vezes(4).map((i) => (
          <Skeleton key={i} className="h-6 w-20" />
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Skeleton className="h-96 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    </Moldura>
  );
}

/** Painel de números: indicadores e gráficos. */
export function EsqueletoDePainel() {
  return (
    <Moldura>
      <Cabecalho acao />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {vezes(4).map((i) => (
          <Skeleton key={i} className="h-28 w-full" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-72 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    </Moldura>
  );
}

/** Quadro de colunas (funil). */
export function EsqueletoDeQuadro() {
  return (
    <Moldura>
      <Cabecalho acao />
      <div className="flex gap-4 overflow-hidden">
        {vezes(5).map((i) => (
          <Skeleton key={i} className="h-[60dvh] w-72 shrink-0" />
        ))}
      </div>
    </Moldura>
  );
}

/** Conversas: lista à esquerda e a conversa ao lado. */
export function EsqueletoDeConversas() {
  return (
    <Moldura>
      <div className="grid gap-4 md:grid-cols-[320px_minmax(0,1fr)]">
        <div className="flex flex-col gap-2">
          {vezes(8).map((i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
        <Skeleton className="hidden h-[70dvh] w-full md:block" />
      </div>
    </Moldura>
  );
}

/** Plano e cobrança: o plano atual, o uso e a vitrine de três planos. */
export function EsqueletoDoPlano() {
  return (
    <Moldura className="mx-auto max-w-[1040px]">
      <Cabecalho />
      <Skeleton className="h-44 w-full" />
      <Skeleton className="h-52 w-full" />
      <div className="grid gap-5 lg:grid-cols-3">
        {vezes(3).map((i) => (
          <Skeleton key={i} className="h-[28rem] w-full" />
        ))}
      </div>
    </Moldura>
  );
}

/** Telas estreitas de entrada (login, cadastro, onboarding). */
export function EsqueletoDeEntrada() {
  return (
    <Moldura className="mx-auto max-w-md p-6">
      <Skeleton className="mx-auto h-8 w-48" />
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-11 w-full" />
    </Moldura>
  );
}
