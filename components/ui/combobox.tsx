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
 * `lib/busca/busca-tolerante.ts`). Teclado: setas, Enter escolhe, Esc fecha.
 * Sem dependência nova: Popover + input.
 *
 * Aparência: Design System Estallo v2 (`.es-select*` e `.es-option*`). Posição,
 * portal, foco e empilhamento continuam sendo do Popover.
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
          data-placeholder={selecionada ? undefined : ""}
          className={cn("es-select", className)}
        >
          <span>{selecionada?.label ?? placeholder}</span>
          <ChevronDown aria-hidden />
        </button>
      </PopoverTrigger>
      {/* Altura e largura limitadas ao que o Radix mediu de espaço livre: perto da
          borda, ou com o teclado do celular aberto, quem encolhe é a lista. */}
      <PopoverContent
        align="start"
        className="flex max-h-(--radix-popover-content-available-height) w-(--radix-popover-trigger-width) max-w-(--radix-popover-content-available-width) min-w-64 flex-col overflow-hidden border-(--ui-control-border) bg-surface-elevated p-0 shadow-lg"
      >
        <input
          autoFocus
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          onKeyDown={aoTeclar}
          placeholder={searchPlaceholder}
          aria-label={searchPlaceholder}
          aria-controls={listaId}
          className="es-select-search"
        />
        <ul id={listaId} role="listbox" className="es-select-list">
          {visiveis.length === 0 ? (
            <li className="es-select-empty">{emptyText}</li>
          ) : (
            visiveis.map((o, i) => {
              const tituloDoGrupo =
                !busca && o.grupo && o.grupo !== visiveis[i - 1]?.grupo ? o.grupo : null;
              return (
                <React.Fragment key={o.value}>
                  {tituloDoGrupo ? (
                    <li role="presentation" className="es-select-group">
                      {tituloDoGrupo}
                    </li>
                  ) : null}
                  <li
                    role="option"
                    aria-selected={o.value === value}
                    aria-disabled={o.disabled || undefined}
                    onMouseEnter={() => setAtivo(i)}
                    onClick={() => escolher(o)}
                    data-active={i === ativo || undefined}
                    className="es-option"
                  >
                    <span className="es-option-content">
                      <span className="es-option-label">{o.label}</span>
                      {o.descricao ? (
                        <span className="es-option-description">{o.descricao}</span>
                      ) : null}
                    </span>
                    {/* Coluna reservada mesmo vazia: a marca não desloca o texto. */}
                    <span className="es-option-indicator">
                      {o.value === value ? <Check aria-hidden /> : null}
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
