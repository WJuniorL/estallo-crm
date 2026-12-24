"use client";

import { useRouter as useRouterDoNext } from "next/navigation";
import { useMemo } from "react";

/** Ouvido por `BarraDeProgressoNavegacao`; `detail` é o destino. */
export const EVENTO_NAVEGANDO = "estallo:navegando";

/**
 * O `useRouter` do Next com sinal de carregamento: a barra do topo só ouvia clique
 * em `<a>`, então o botão que navega por `router.push` ficava sem resposta nenhuma
 * até o servidor devolver a página. Em `/app` e `/admin`, quem usa `push` importa daqui
 * (vigiado por `tests/unit/toda-pagina-tem-carregamento.test.ts`).
 */
export function useRouter(): ReturnType<typeof useRouterDoNext> {
  const router = useRouterDoNext();
  return useMemo(
    () => ({
      ...router,
      push: (href, opcoes) => {
        window.dispatchEvent(new CustomEvent(EVENTO_NAVEGANDO, { detail: href }));
        if (opcoes) router.push(href, opcoes);
        else router.push(href);
      },
    }),
    [router],
  );
}
