import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

const LARGURAS = ["w-full", "w-11/12", "w-4/5", "w-full", "w-3/4"];

/**
 * O estado de carregamento de um BLOCO dentro da tela (aba, cartão, diálogo).
 * Substitui o texto solto "Carregando…", que não conta como feedback
 * (`docs/design-system/27-carregamento.md`). O rótulo segue para leitor de tela.
 */
export function Carregando({
  rotulo,
  linhas = 3,
  className,
}: {
  /** Já traduzido por quem chama. */
  rotulo: string;
  linhas?: number;
  className?: string;
}) {
  return (
    <div role="status" aria-busy="true" className={cn("flex w-full flex-col gap-3", className)}>
      <span className="sr-only">{rotulo}</span>
      {Array.from({ length: linhas }, (_, i) => (
        <Skeleton key={i} className={cn("h-9", LARGURAS[i % LARGURAS.length])} />
      ))}
    </div>
  );
}
