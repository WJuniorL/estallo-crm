import * as React from "react";

import { cn } from "@/lib/utils";

/**
 * Controle segmentado — o "Valor | Quantidade" do dashboard, agora compartilhado.
 *
 * Escolha única entre poucas opções vizinhas (visão Quadro/Lista, Mês/Semana, E/OU).
 * Cada opção é um `<button type="button" aria-pressed>`: o contrato de acessibilidade e
 * de teste é o mesmo dos controles que existiam à mão em cada tela. Quem precisa de abas
 * que trocam de painel usa `Tabs`; quem liga e desliga uma coisa usa `Switch`.
 *
 * Aparência do dashboard (`.segment`): trilho com borda, opção de 32px, a escolhida
 * em tinta cheia (texto sobre fundo invertido) com a sombra de elevação.
 */
export interface SegmentedOption<T extends string> {
  value: T;
  label: React.ReactNode;
  /** Ícone antes do rótulo. */
  icon?: React.ReactNode;
  disabled?: boolean;
  title?: string;
  /** Nome acessível, quando o rótulo visível some (ex.: só ícone no celular). */
  ariaLabel?: string;
  testId?: string;
}

export interface SegmentedControlProps<T extends string> extends Omit<
  React.HTMLAttributes<HTMLDivElement>,
  "onChange" | "children"
> {
  options: readonly SegmentedOption<T>[];
  value: T;
  onValueChange: (value: T) => void;
  /** Nome do grupo para leitor de tela. */
  ariaLabel: string;
  /** Classe extra de cada botão (ex.: largura mínima). */
  optionClassName?: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onValueChange,
  ariaLabel,
  className,
  optionClassName,
  ...rest
}: SegmentedControlProps<T>) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-lg border border-border bg-bg p-1",
        className,
      )}
      {...rest}
    >
      {options.map((o) => {
        const ativa = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={ativa}
            aria-label={o.ariaLabel}
            title={o.title}
            disabled={o.disabled}
            data-testid={o.testId}
            onClick={() => onValueChange(o.value)}
            className={cn(
              // `min-h-11 lg:min-h-8`: 44px onde o dedo aciona, 32px do dashboard no cursor.
              "inline-flex min-h-11 items-center justify-center gap-2 rounded-md border-0 px-3 py-1 text-[length:var(--ui-text-body)] font-medium leading-[1.4] whitespace-nowrap transition-colors duration-fast lg:min-h-8",
              "focus-visible:outline-(length:--ui-focus-width) focus-visible:outline-offset-(--ui-focus-offset) focus-visible:outline-solid focus-visible:outline-(color:--ui-focus)",
              "disabled:pointer-events-none disabled:opacity-45 [&_svg]:size-4.5 [&_svg]:shrink-0",
              ativa
                ? "bg-text text-bg shadow-(--ui-raised-shadow)"
                : "bg-transparent text-text-muted hover:bg-surface-elevated hover:text-text",
              optionClassName,
            )}
          >
            {o.icon}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
