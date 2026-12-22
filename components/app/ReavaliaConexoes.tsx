"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Quem reconecta um número avisa por aqui; o aviso do topo reavalia na hora. */
export const EVENTO_CONEXOES_MUDARAM = "estallo:conexoes-mudaram";

const A_CADA_MS = 30_000;

/**
 * Faz o aviso de "número desconectado" sumir sozinho quando o número volta.
 *
 * A lista de conexões caídas vem do layout de `/app` (servidor) e o layout
 * persiste entre navegações: sem nova renderização o dado fica velho, e a
 * faixa só sumia no F5. Aqui o layout é re-renderizado (`router.refresh`) ao
 * reconectar pela tela, ao voltar o foco para a aba e, enquanto houver
 * conexão caída, a cada 30 s com a aba visível. Sem queda, não consulta nada.
 */
export function ReavaliaConexoes({ ativa }: { ativa: boolean }) {
  const router = useRouter();
  useEffect(() => {
    const atualizar = () => router.refresh();
    window.addEventListener(EVENTO_CONEXOES_MUDARAM, atualizar);
    if (!ativa) return () => window.removeEventListener(EVENTO_CONEXOES_MUDARAM, atualizar);
    const aoVoltar = () => document.visibilityState === "visible" && atualizar();
    const iv = setInterval(aoVoltar, A_CADA_MS);
    document.addEventListener("visibilitychange", aoVoltar);
    return () => {
      window.removeEventListener(EVENTO_CONEXOES_MUDARAM, atualizar);
      document.removeEventListener("visibilitychange", aoVoltar);
      clearInterval(iv);
    };
  }, [ativa, router]);
  return null;
}
