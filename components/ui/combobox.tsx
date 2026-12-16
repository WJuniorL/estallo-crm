"use client";

import * as React from "react";
import { Check, ChevronDown } from "lucide-react";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { filtrarOrdenado, type OpcaoBuscavel } from "@/lib/busca/busca-tolerante";
import { cn } from "@/lib/utils";

export interface OpcaoDoCombobox extends OpcaoBuscavel {
  /** Linha pequena sob o nome (explicação curta). */
  descricao?: string;
  /** Agrupa as opções sob um título (só quando a busca está vazia). */
  grupo?: string;
  disabled?: boolean;
}

interface Props {
  value: string;
  onValueChange: (value: string) => void;
  options: readonly OpcaoDoCombobox[];
  placeholder: string;
  searchPlaceholder?: string;
  emptyText?: string;
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
  /** Não mostra a opção escolhida no gatilho (usado em "Adicionar ação"). */
  semValorSelecionado?: boolean;
}

/**
 * Seletor com busca inteligente (acento, sinônimos, erro de digitação — ver
 * `lib/busca/busca-tolerante.ts`). Mesma aparência do `Select`; teclado: setas,
 * Enter escolhe, Esc fecha. Sem dependência nova: Popover + input.
 */
export function Combobox({
  value,
  onValueChange,
  options,
  placeholder,
  searchPlaceholder = "Buscar…",
  emptyText = "Nada encontrado.",
  disabled,
  className,
  semValorSelecionado,
  ...rest
}: Props) {
  const [open, setOpen] = React.useState(false);
  const [busca, setBusca] = React.useState("");
  const [ativo, setAtivo] = React.useState(0);
  const listaId = React.useId();

  const visiveis = React.useMemo(() => filtrarOrdenado(options, busca), [options, busca]);
  const selecionada = semValorSelecionado ? undefined : options.find((o) => o.value === value);

  React.useEffect(() => setAtivo(0), [busca, open]);

  const escolher = (o: OpcaoDoCombobox | undefined) => {
    if (!o || o.disabled) return;
    onValueChange(o.value);
    setOpen(false);
    setBusca("");
  };

  const aoTeclar = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setAtivo((i) => Math.min(i + 1, visiveis.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setAtivo((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      escolher(visiveis[ativo]);
    }
  };

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setBusca("");
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-controls={open ? listaId : undefined}
          aria-label={rest["aria-label"]}
          disabled={disabled}
          className={cn(
            "flex h-9 min-h-11 w-full items-center justify-between gap-2 rounded-md border border-input bg-transparent px-3 py-2 text-left text-sm whitespace-nowrap shadow-sm ring-offset-background focus:ring-1 focus:ring-ring focus:outline-hidden disabled:cursor-not-allowed disabled:opacity-50 lg:min-h-0",
            !selecionada && "text-muted-foreground",
            className,
          )}
        >
          <span className="line-clamp-1">{selecionada?.label ?? placeholder}</span>
          <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--radix-popover-trigger-width) min-w-64 p-0">
        <input
          autoFocus
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          onKeyDown={aoTeclar}
          placeholder={searchPlaceholder}
          aria-label={searchPlaceholder}
          aria-controls={listaId}
          className="w-full border-b border-border bg-transparent px-3 py-2 text-sm outline-hidden placeholder:text-muted-foreground"
        />
        <ul id={listaId} role="listbox" className="max-h-64 overflow-y-auto p-1">
          {visiveis.length === 0 ? (
            <li className="px-2 py-3 text-center text-sm text-muted-foreground">{emptyText}</li>
          ) : (
            visiveis.map((o, i) => {
              const tituloDoGrupo =
                !busca && o.grupo && o.grupo !== visiveis[i - 1]?.grupo ? o.grupo : null;
              return (
                <React.Fragment key={o.value}>
                  {tituloDoGrupo ? (
                    <li role="presentation" className="px-2 pt-2 pb-1 text-xs font-semibold text-muted-foreground">
                      {tituloDoGrupo}
                    </li>
                  ) : null}
                  <li
                    role="option"
                    aria-selected={o.value === value}
                    aria-disabled={o.disabled || undefined}
                    onMouseEnter={() => setAtivo(i)}
                    onClick={() => escolher(o)}
                    className={cn(
                      "flex cursor-pointer items-start gap-2 rounded-sm px-2 py-1.5 text-sm select-none",
                      i === ativo && "bg-accent text-accent-foreground dark:bg-accent-700",
                      o.disabled && "pointer-events-none opacity-50",
                    )}
                  >
                    <Check className={cn("mt-0.5 h-4 w-4 shrink-0", o.value === value ? "opacity-100" : "opacity-0")} />
                    <span className="min-w-0">
                      <span className="block">{o.label}</span>
                      {o.descricao ? (
                        <span className="block text-xs text-muted-foreground">{o.descricao}</span>
                      ) : null}
                    </span>
                  </li>
                </React.Fragment>
              );
            })
          )}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
