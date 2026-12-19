import * as React from "react";

import { cn } from "@/lib/utils";

const Textarea = React.forwardRef<HTMLTextAreaElement, React.ComponentProps<"textarea">>(
  ({ className, ...props }, ref) => {
    return (
      <textarea
        className={cn(
          "flex min-h-[80px] w-full resize-y rounded-sm border border-(--ui-control-border) bg-(--ui-field-bg) px-3 py-3",
          // `text-base md:text-sm` — pelo mesmo motivo do `components/ui/input.tsx`:
          // o Safari do iPhone dá zoom na página quando o campo recebe foco com
          // fonte menor que 16px, e `text-sm` são 14. A régua inteira está no
          // comentário daquele arquivo.
          "text-base leading-relaxed text-text placeholder:text-(--ui-placeholder) md:text-[length:var(--ui-text-body)]",
          "transition-[border-color,background-color] duration-fast ease-out",
          "enabled:hover:border-(--ui-control-border-hover)",
          "focus-visible:border-(--ui-focus) focus-visible:ring-1 focus-visible:ring-(--ui-focus) focus-visible:outline-hidden",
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
Textarea.displayName = "Textarea";

export { Textarea };
