import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

/**
 * Badge — Design System Estallo v2.
 * Variants: default (selecionado/marca), neutral, success, warning, error, info.
 * Compat aliases: secondary -> neutral, destructive -> error, outline -> neutral.
 * Os tons vêm dos pares `--ui-*-bg/text/border`; só a aparência muda, nunca o conteúdo.
 */
const badgeVariants = cva(
  [
    "inline-flex min-h-6 items-center gap-1 whitespace-nowrap rounded-sm border px-2",
    "text-[length:var(--ui-text-secondary)] font-medium leading-5 tabular-nums",
    "transition-colors duration-fast ease-out",
    "focus:outline-hidden focus-visible:ring-2 focus-visible:ring-(--ui-focus) focus-visible:ring-offset-2",
  ].join(" "),
  {
    variants: {
      variant: {
        default: "border-transparent bg-(--ui-selected-bg) text-(--ui-selected-fg)",
        neutral: "border-border bg-surface-elevated text-text-muted",
        success: "border-(--ui-success-border) bg-(--ui-success-bg) text-(--ui-success-text)",
        warning: "border-(--ui-warning-border) bg-(--ui-warning-bg) text-(--ui-warning-text)",
        error: "border-(--ui-danger-border) bg-(--ui-danger-bg) text-(--ui-danger-text)",
        info: "border-(--ui-info-border) bg-(--ui-info-bg) text-(--ui-info-text)",
        // shadcn aliases
        secondary: "border-border bg-surface-elevated text-text-muted",
        destructive: "border-(--ui-danger-border) bg-(--ui-danger-bg) text-(--ui-danger-text)",
        outline: "border-border bg-transparent text-text",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>, VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
