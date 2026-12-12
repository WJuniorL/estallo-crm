"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * As faixas do topo de `/app` (suporte, conexão caída, cobrança, Otis Coins).
 *
 * A casca e as telas de altura fixa medem a janela inteira (`100dvh`); sem
 * descontar a faixa, a tela passava da janela pela altura dela e o botão do Otis
 * cobria o composer. A altura é medida (a faixa quebra em duas linhas no
 * celular) e publicada em `--faixas-topo`. O bloco é `sticky` para as faixas, a
 * barra do topo e a lateral ficarem empilhadas ao rolar.
 */
export function FaixasDoTopo({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const raiz = document.documentElement.style;
    const observador = new ResizeObserver(() => raiz.setProperty("--faixas-topo", `${el.offsetHeight}px`));
    observador.observe(el);
    return () => {
      observador.disconnect();
      raiz.removeProperty("--faixas-topo");
    };
  }, []);
  return (
    <div ref={ref} data-faixas-topo="" className="sticky top-0 z-50">
      {children}
    </div>
  );
}
