"use client";

import * as React from "react";
import * as SwitchPrimitives from "@radix-ui/react-switch";

import { cn } from "@/lib/utils";

/**
 * Switch — Design System Estallo v2 (`.es-switch`).
 * O Radix continua dono do papel `switch`, de `data-state`, `aria-checked`, `disabled`
 * e do teclado; as classes `.es-*` só pintam. A trilha tem 24px de altura em qualquer
 * tela (para não crescer a linha onde ele está) e, no toque, uma área invisível de
 * 44px (`--ui-touch-target`) por `::after`, sem mexer no layout.
 */
const Switch = React.forwardRef<
  React.ElementRef<typeof SwitchPrimitives.Root>,
  React.ComponentPropsWithoutRef<typeof SwitchPrimitives.Root>
>(({ className, ...props }, ref) => (
  <SwitchPrimitives.Root
    className={cn(
      "es-switch peer h-6 min-h-6 w-10 min-w-10 after:absolute after:top-1/2 after:left-1/2 after:h-11 after:w-11 after:-translate-x-1/2 after:-translate-y-1/2 after:content-[''] lg:after:hidden",
      "focus-visible:ring-2 focus-visible:ring-(--ui-focus) focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-hidden",
      className,
    )}
    {...props}
    ref={ref}
  >
    <SwitchPrimitives.Thumb className="es-switch-thumb pointer-events-none" />
  </SwitchPrimitives.Root>
));
Switch.displayName = SwitchPrimitives.Root.displayName;

export { Switch };
