import * as React from "react";

import { cn } from "@/lib/utils";

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          // `min-h-11 lg:min-h-0` — 44px de altura onde o dedo aciona.
          //
          // `h-10` são 40px, quatro abaixo do piso. Medido em 360px: 74 campos
          // em Configurações da organização, 4 na Auditoria, a busca de
          // Contatos e a de Agentes — todos curtos, e campo é o controle em que
          // errar o toque custa mais (põe o cursor na palavra errada).
          //
          // `min-h` em vez de trocar o `h-10`: o campo que o chamador
          // dimensionou à mão continua com a medida dele.
          "flex h-10 min-h-11 w-full rounded-sm border border-(--ui-control-border) bg-(--ui-field-bg) px-3 py-2 lg:min-h-0",
          // `text-base md:text-sm` — e isto é conserto de COMPORTAMENTO, não de
          // tipografia.
          //
          // O Safari do iPhone dá ZOOM na página inteira quando um campo recebe
          // foco com fonte computada MENOR que 16px. `text-sm` são 14px, então
          // TODO campo de texto do produto — busca, formulário, login, convite —
          // saltava a escala da tela ao ser tocado, e sair do campo não desfazia
          // o salto: a pessoa seguia navegando um app ampliado, com a barra
          // lateral e o cabeçalho fora da vista.
          //
          // O conserto é a fonte. O outro caminho seria `maximum-scale=1` no
          // viewport de `app/layout.tsx`, e ele é pior: impede QUALQUER zoom,
          // inclusive o de quem precisa ampliar para ler. Barreira de
          // acessibilidade para resolver um incômodo de layout.
          //
          // De `md` para cima o campo usa a escala do Design System v2 (15px).
          //
          // Cores, borda, foco e estados vêm dos tokens `--ui-*` de
          // `app/estallo-tokens.css`; só a aparência mudou, nenhuma prop.
          "text-base text-text placeholder:text-(--ui-placeholder) md:text-[length:var(--ui-text-body)]",
          "transition-[border-color,background-color] duration-fast ease-out",
          "enabled:hover:border-(--ui-control-border-hover)",
          "focus-visible:border-(--ui-focus) focus-visible:ring-1 focus-visible:ring-(--ui-focus) focus-visible:outline-hidden",
          "file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-text",
          "disabled:cursor-not-allowed disabled:border-(--ui-disabled-border) disabled:bg-(--ui-disabled-bg) disabled:text-(--ui-disabled-fg)",
          "aria-[invalid=true]:border-(--ui-danger-border) aria-[invalid=true]:focus-visible:ring-(--ui-danger-border) aria-[invalid=true]:enabled:hover:border-(--ui-danger-border)",
          className,
        )}
        ref={ref}
        {...props}
      />
    );
  },
);
Input.displayName = "Input";

export { Input };
