"use client";

import * as React from "react";

import { CircleNotch } from "@/lib/ui/icons";
import { cn } from "@/lib/utils";

/** Quanto tempo um clique espera a ação começar (validação do formulário, por exemplo). */
const ESPERA_DA_ACAO_MS = 1_500;

export interface PropsDoBotaoOcupado extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  carregando: boolean;
}

/**
 * O botão que mostra que está trabalhando (`docs/design-system/27-carregamento.md`).
 *
 * Quem gira é o botão CLICADO. Várias telas usam um estado só para uma fileira de
 * botões ("ocupado"); se todos girassem, ninguém saberia qual foi acionado. Os
 * outros ficam só desabilitados, pelo `disabled` de sempre. Enter num formulário
 * também conta: o navegador dispara o clique no botão de envio.
 *
 * Mora fora de `button.tsx` porque usa estado, e `buttonVariants` precisa
 * continuar importável por Server Component.
 */
export const BotaoOcupado = React.forwardRef<HTMLButtonElement, PropsDoBotaoOcupado>(
  ({ carregando, className, children, onClick, disabled, ...props }, ref) => {
    const [clicado, setClicado] = React.useState(false);
    const [antes, setAntes] = React.useState(carregando);
    const ocupado = React.useRef(carregando);
    const relogio = React.useRef<ReturnType<typeof setTimeout> | null>(null);

    // Ajuste durante a renderização (padrão do React): a ação terminou, o clique foi atendido.
    if (antes !== carregando) {
      setAntes(carregando);
      if (!carregando) setClicado(false);
    }
    React.useEffect(() => {
      ocupado.current = carregando;
    }, [carregando]);
    React.useEffect(
      () => () => {
        if (relogio.current) clearTimeout(relogio.current);
      },
      [],
    );

    const girando = carregando && clicado;
    return (
      <button
        ref={ref}
        {...props}
        disabled={disabled || carregando}
        aria-busy={girando || undefined}
        className={cn(className, girando && "[&_svg:not([data-giro])]:hidden")}
        onClick={(e) => {
          setClicado(true);
          if (relogio.current) clearTimeout(relogio.current);
          // Clique que não virou ação (campo inválido) não pode girar numa ação futura.
          relogio.current = setTimeout(() => {
            if (!ocupado.current) setClicado(false);
          }, ESPERA_DA_ACAO_MS);
          onClick?.(e);
        }}
      >
        {girando && <CircleNotch data-giro aria-hidden className="animate-spin" />}
        {children}
      </button>
    );
  },
);
BotaoOcupado.displayName = "BotaoOcupado";
