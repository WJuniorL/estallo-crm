"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Quem reconecta um número avisa por aqui; o aviso do topo reavalia na hora. */
export const EVENTO_CONEXOES_MUDARAM = "estallo:conexoes-mudaram";

/**
 * Faz o aviso de "número desconectado" sumir sozinho quando o número volta.
 *
 * A lista de conexões caídas vem do layout de `/app` (servidor) e o layout
 * persiste entre navegações: sem nova renderização o dado fica velho, e a
 * faixa só sumia no F5. Aqui o layout é re-renderizado (`router.refresh`)
 * somente quando uma conexão é feita pela tela. Sem polling.
 */
export function ReavaliaConexoes() {
  const router = useRouter();
  useEffect(() => {
    const atualizar = () => router.refresh();
    window.addEventListener(EVENTO_CONEXOES_MUDARAM, atualizar);
    return () => window.removeEventListener(EVENTO_CONEXOES_MUDARAM, atualizar);
  }, [router]);
  return null;
}
