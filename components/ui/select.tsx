"use client";

import * as React from "react";
import * as SelectPrimitive from "@radix-ui/react-select";
import { Check, ChevronDown, ChevronUp } from "lucide-react";

import { cn } from "@/lib/utils";

const Select = SelectPrimitive.Root;

const SelectGroup = SelectPrimitive.Group;

const SelectValue = SelectPrimitive.Value;

const SelectTrigger = React.forwardRef<
  React.ElementRef<typeof SelectPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.Trigger>
>(({ className, children, ...props }, ref) => (
  <SelectPrimitive.Trigger
    ref={ref}
    className={cn(
      // `min-h-11 lg:min-h-0` — 44px de altura onde o dedo aciona.
      //
      // `h-9` são 36px, e o gatilho do seletor é porta de decisão: medido em
      // 360px, o fuso em Configurações, o período em Atividades e o filtro em
      // Tarefas estavam todos abaixo do piso. `min-h` em vez de trocar o
      // `h-9`: assim o seletor que o chamador dimensionou à mão não muda.
      //
      // `lg:` é o mesmo corte de `components/ui/button.tsx`.
      "flex h-10 min-h-11 w-full items-center justify-between rounded-md border border-(--ui-control-border) bg-(--ui-control-bg) px-3 py-2 text-[length:var(--ui-text-body)] whitespace-nowrap text-text focus:border-(--color-interaction-border) focus:outline-hidden focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-(color:--ui-focus-complement) enabled:hover:border-(--ui-control-border-hover) disabled:cursor-not-allowed disabled:border-(--ui-disabled-border) disabled:bg-(--ui-disabled-bg) disabled:text-(--ui-disabled-fg) aria-[invalid=true]:border-(--ui-danger-border) data-[placeholder]:text-(--ui-placeholder) lg:min-h-0 [&>span]:line-clamp-1",
      className,
    )}
    {...props}
  >
    {children}
    <SelectPrimitive.Icon asChild>
      <ChevronDown className="h-4 w-4 opacity-50" />
    </SelectPrimitive.Icon>
  </SelectPrimitive.Trigger>
));
SelectTrigger.displayName = SelectPrimitive.Trigger.displayName;

const SelectScrollUpButton = React.forwardRef<
  React.ElementRef<typeof SelectPrimitive.ScrollUpButton>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.ScrollUpButton>
>(({ className, ...props }, ref) => (
  <SelectPrimitive.ScrollUpButton
    ref={ref}
    className={cn("flex cursor-default items-center justify-center py-1", className)}
    {...props}
  >
    <ChevronUp className="h-4 w-4" />
  </SelectPrimitive.ScrollUpButton>
));
SelectScrollUpButton.displayName = SelectPrimitive.ScrollUpButton.displayName;

const SelectScrollDownButton = React.forwardRef<
  React.ElementRef<typeof SelectPrimitive.ScrollDownButton>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.ScrollDownButton>
>(({ className, ...props }, ref) => (
  <SelectPrimitive.ScrollDownButton
    ref={ref}
    className={cn("flex cursor-default items-center justify-center py-1", className)}
    {...props}
  >
    <ChevronDown className="h-4 w-4" />
  </SelectPrimitive.ScrollDownButton>
));
SelectScrollDownButton.displayName = SelectPrimitive.ScrollDownButton.displayName;

const SelectContent = React.forwardRef<
  React.ElementRef<typeof SelectPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.Content>
>(({ className, children, position = "popper", ...props }, ref) => (
  <SelectPrimitive.Portal>
    <SelectPrimitive.Content
      ref={ref}
      className={cn(
        "ds-painel relative z-50 max-h-(--radix-select-content-available-height) min-w-[8rem] origin-(--radix-select-content-transform-origin) overflow-x-hidden overflow-y-auto rounded-lg border border-(--ui-overlay-border) bg-(--ui-overlay-bg) text-text shadow-(--ui-overlay-shadow)",
        position === "popper" &&
          "data-[side=bottom]:translate-y-1 data-[side=left]:-translate-x-1 data-[side=right]:translate-x-1 data-[side=top]:-translate-y-1",
        className,
      )}
      position={position}
      {...props}
    >
      <SelectScrollUpButton />
      <SelectPrimitive.Viewport
        className={cn(
          "p-1",
          position === "popper" &&
            "h-[var(--radix-select-trigger-height)] w-full min-w-[var(--radix-select-trigger-width)]",
        )}
      >
        {children}
      </SelectPrimitive.Viewport>
      <SelectScrollDownButton />
    </SelectPrimitive.Content>
  </SelectPrimitive.Portal>
));
SelectContent.displayName = SelectPrimitive.Content.displayName;

const SelectLabel = React.forwardRef<
  React.ElementRef<typeof SelectPrimitive.Label>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.Label>
>(({ className, ...props }, ref) => (
  <SelectPrimitive.Label
    ref={ref}
    className={cn(
      "px-3 pt-2 pb-1 text-[length:var(--ui-text-secondary)] font-semibold text-text-muted",
      className,
    )}
    {...props}
  />
));
SelectLabel.displayName = SelectPrimitive.Label.displayName;

const SelectItem = React.forwardRef<
  React.ElementRef<typeof SelectPrimitive.Item>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.Item> & {
    /** Segunda linha, menor, só na lista aberta: fica FORA do `ItemText`, então
     *  o campo fechado mostra só o rótulo (ex.: a categoria do produto). */
    descricao?: React.ReactNode;
  }
>(({ className, children, descricao, ...props }, ref) => (
  <SelectPrimitive.Item
    ref={ref}
    className={cn(
      // Percorrida ≠ escolhida, como no Combobox: a percorrida é contorno e
      // fundo de hover, a escolhida é fundo e cor de seleção.
      "group relative flex min-h-10 w-full cursor-pointer items-center rounded-sm border border-transparent py-2 pr-9 pl-3 text-[length:var(--ui-text-body)] outline-hidden select-none data-[disabled]:pointer-events-none data-[disabled]:text-(--ui-disabled-fg) data-[highlighted]:bg-(--ui-option-hover) data-[highlighted]:outline-2 data-[highlighted]:-outline-offset-2 data-[highlighted]:outline-(--ui-focus) data-[state=checked]:bg-(--ui-option-active-bg) data-[state=checked]:text-(--ui-option-active-fg)",
      descricao && "flex-col items-start gap-0.5 py-2",
      className,
    )}
    {...props}
  >
    <span className="absolute top-1/2 right-3 flex h-4 w-4 -translate-y-1/2 items-center justify-center">
      <SelectPrimitive.ItemIndicator>
        <Check className="h-4 w-4" />
      </SelectPrimitive.ItemIndicator>
    </span>
    <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
    {descricao && (
      <span className="text-[length:var(--ui-text-secondary)] text-text-muted group-data-[state=checked]:text-inherit">
        {descricao}
      </span>
    )}
  </SelectPrimitive.Item>
));
SelectItem.displayName = SelectPrimitive.Item.displayName;

const SelectSeparator = React.forwardRef<
  React.ElementRef<typeof SelectPrimitive.Separator>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.Separator>
>(({ className, ...props }, ref) => (
  <SelectPrimitive.Separator
    ref={ref}
    className={cn("-mx-1 my-1 h-px bg-border", className)}
    {...props}
  />
));
SelectSeparator.displayName = SelectPrimitive.Separator.displayName;

export {
  Select,
  SelectGroup,
  SelectValue,
  SelectTrigger,
  SelectContent,
  SelectLabel,
  SelectItem,
  SelectSeparator,
  SelectScrollUpButton,
  SelectScrollDownButton,
};
