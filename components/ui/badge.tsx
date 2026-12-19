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
        default: "border-transparent bg-(--ui-badge-blue-bg) text-(--ui-badge-blue-fg)",
        neutral: "border-transparent bg-(--ui-badge-neutral-bg) text-(--ui-badge-neutral-fg)",
        success: "border-transparent bg-(--ui-badge-green-bg) text-(--ui-badge-green-fg)",
        warning: "border-transparent bg-(--ui-badge-amber-bg) text-(--ui-badge-amber-fg)",
        error: "border-transparent bg-(--ui-badge-rose-bg) text-(--ui-badge-rose-fg)",
        info: "border-transparent bg-(--ui-badge-blue-bg) text-(--ui-badge-blue-fg)",
        // shadcn aliases
        secondary: "border-transparent bg-(--ui-badge-neutral-bg) text-(--ui-badge-neutral-fg)",
        destructive: "border-transparent bg-(--ui-badge-rose-bg) text-(--ui-badge-rose-fg)",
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
