import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { BotaoOcupado } from "@/components/ui/botao-ocupado";
import { cn } from "@/lib/utils";

/**
 * Button — Design System Estallo v2.
 * Variants:
 *   - primary (default): ação principal, tokens `--ui-action-*` (azul profundo no claro,
 *     azul claro com texto escuro no escuro)
 *   - secondary: superfície de controle com borda, ação do mesmo grupo
 *   - ghost: transparente, hover suave (toolbar/inline)
 *   - destructive: ação destrutiva, tokens `--ui-action-danger-*`
 *   - outline: alias de secondary com fundo transparente (compat shadcn)
 *   - link: só texto, sublinhado
 *   - default: alias de primary (compat shadcn)
 *
 * Só a aparência vem do v2: props, `asChild`, `type`, `disabled` e `ref` não mudam.
 */
const buttonVariants = cva(
  [
    "inline-flex items-center justify-center gap-2 whitespace-nowrap",
    "rounded-md font-medium text-[length:var(--ui-text-body)] leading-[1.4]",
    // Sem `translate`: o v2 não desloca o controle ao pressionar (06-components.md).
    // O feedback do toque é a troca de fundo em `active:`, instantânea como o recuo era.
    "transition-[background-color,border-color,color,box-shadow]",
    "duration-fast ease-out",
    "focus-visible:outline-(length:--ui-focus-width) focus-visible:outline-offset-(--ui-focus-offset) focus-visible:outline-solid focus-visible:outline-(color:--ui-focus)",
    "disabled:pointer-events-none",
    "[&_svg]:pointer-events-none [&_svg]:size-4.5 [&_svg]:shrink-0",
  ].join(" "),
  {
    variants: {
      variant: {
        primary:
          "border border-(--ui-action-bg) bg-(--ui-action-bg) font-[650] text-(--ui-action-fg) hover:border-(--ui-action-hover) hover:bg-(--ui-action-hover) active:bg-(--ui-action-active) disabled:border-(--ui-disabled-border) disabled:bg-(--ui-disabled-bg) disabled:text-(--ui-disabled-fg)",
        default:
          "border border-(--ui-action-bg) bg-(--ui-action-bg) font-[650] text-(--ui-action-fg) hover:border-(--ui-action-hover) hover:bg-(--ui-action-hover) active:bg-(--ui-action-active) disabled:border-(--ui-disabled-border) disabled:bg-(--ui-disabled-bg) disabled:text-(--ui-disabled-fg)",
        secondary:
          "focus-visible:border-(--color-interaction-border) focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-(color:--ui-focus-complement) border border-(--ui-control-border) bg-(--ui-control-bg) text-text hover:border-(--ui-control-border-hover) hover:bg-(--ui-hover-bg) active:bg-(--ui-active-bg) disabled:border-(--ui-disabled-border) disabled:bg-(--ui-disabled-bg) disabled:text-(--ui-disabled-fg)",
        outline:
          "focus-visible:border-(--color-interaction-border) focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-(color:--ui-focus-complement) border border-(--ui-control-border) bg-transparent text-text hover:border-(--ui-control-border-hover) hover:bg-(--ui-hover-bg) active:bg-(--ui-active-bg) disabled:border-(--ui-disabled-border) disabled:text-(--ui-disabled-fg)",
        ghost:
          "border border-transparent bg-transparent text-(--ui-link) hover:bg-(--ui-hover-bg) active:bg-(--ui-active-bg) disabled:text-(--ui-disabled-fg)",
        destructive:
          "border border-(--ui-action-danger-bg) bg-(--ui-action-danger-bg) font-[650] text-(--ui-action-danger-fg) hover:bg-(--ui-action-danger-hover) active:bg-(--ui-action-danger-active) disabled:border-(--ui-disabled-border) disabled:bg-(--ui-disabled-bg) disabled:text-(--ui-disabled-fg)",
        link: "h-auto border-0 bg-transparent p-0 text-(--ui-link) underline underline-offset-4 decoration-1 hover:decoration-2 disabled:text-(--ui-disabled-fg)",
      },
      // Alturas de toque: abaixo de `lg` toda variante bate os 44px (--ui-touch-target);
      // de `lg:` pra cima, onde quem aciona é cursor, valem as alturas do v2:
      // 36 (sm), 40 (padrão), 48 (lg).
      size: {
        sm: "h-11 px-3 lg:h-9",
        default: "h-11 px-3 lg:h-10",
        md: "h-11 px-3 lg:h-10",
        lg: "h-11 px-5 lg:h-12",
        icon: "h-11 w-11 lg:h-10 lg:w-10",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  /**
   * A ação deste botão está em andamento. Obrigatório em todo botão que grava,
   * envia ou navega: o botão clicado gira e os demais só desabilitam. Vigiado por
   * `tests/unit/botao-ocupado-mostra-que-trabalha.test.ts`.
   */
  carregando?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, carregando, ...props }, ref) => {
    if (carregando !== undefined && !asChild) {
      return (
        <BotaoOcupado
          ref={ref}
          carregando={carregando}
          className={cn(buttonVariants({ variant, size, className }))}
          {...props}
        />
      );
    }
    const Comp = asChild ? Slot : "button";
    return (
      <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />
    );
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
