import { Skeleton } from "@/components/ui/skeleton";

/** O corpo de uma aba da configuração do funil enquanto o funil carrega: lista de etapas e detalhe. */
export function EsqueletoDoPainelDoFunil() {
  return (
    <div className="grid gap-4 md:grid-cols-[minmax(0,320px)_1fr]" aria-hidden>
      <div className="flex flex-col gap-2 rounded-[14px] border border-border bg-surface p-3">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-11 w-full" />
        ))}
      </div>
      <div className="flex flex-col gap-3 rounded-[14px] border border-border bg-surface p-5">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    </div>
  );
}

/** A tela inteira (título, seletor de funil, abas e painel) — o `loading.tsx` da rota usa esta. */
export function EsqueletoDaConfigDoFunil() {
  return (
    <div className="flex flex-col gap-4" role="status" aria-busy="true">
      <Skeleton className="h-8 w-56" />
      <Skeleton className="h-10 w-72" />
      <div className="flex gap-7">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-6 w-24" />
        ))}
      </div>
      <EsqueletoDoPainelDoFunil />
    </div>
  );
}
