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
  /** Cor de identificação (bolinha antes do nome) — usada nas etapas do funil. */
  cor?: string | null;
}

interface Props {
  /** Controlado. Sem ele, o componente guarda o valor (use com `defaultValue` e `name`). */
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  options: readonly OpcaoDoCombobox[];
  placeholder: string;
  searchPlaceholder?: string;
  emptyText?: string;
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
  /** Para `<Label htmlFor>` e para os testes que já achavam o campo por esse id. */
  id?: string;
  "data-testid"?: string;
  /** Entra no envio do formulário (GET ou POST) com o valor escolhido, como o select nativo. */
  name?: string;
  /** Impede o envio do formulário sem escolha, com a mesma mensagem do navegador. */
  required?: boolean;
  /** Não mostra a opção escolhida no gatilho (usado em "Adicionar ação"). */
  semValorSelecionado?: boolean;
}

/** Rola só a lista. `scrollIntoView` rolaria também o modal ou a página. */
function manterNaLista(opcao: HTMLLIElement | null) {
  const lista = opcao?.parentElement;
  if (!opcao || !lista) return;
  const fim = opcao.offsetTop + opcao.offsetHeight;
  if (opcao.offsetTop < lista.scrollTop) lista.scrollTop = opcao.offsetTop;
  else if (fim > lista.scrollTop + lista.clientHeight) lista.scrollTop = fim - lista.clientHeight;
}

/**
 * Seletor com busca inteligente (acento, sinônimos, erro de digitação — ver
 * `lib/busca/busca-tolerante.ts`). Teclado: setas, Enter escolhe, Esc fecha.
 * Sem dependência nova: Popover + input.
 *
 * Aparência: Design System Estallo v2 (`.es-select*` e `.es-option*`). Posição,
 * portal, foco e empilhamento continuam sendo do Popover.
 *
 * Contrato: abrir, pesquisar e percorrer NUNCA chamam `onValueChange`. Só o clique
 * ou o Enter sobre a opção ativa confirma, e uma vez por abertura — o consumidor
 * pode executar algo ao confirmar ("Adicionar ação" acrescenta um bloco).
 */
export function Combobox({
  value: valorControlado,
  defaultValue = "",
  onValueChange,
  options,
  placeholder,
  searchPlaceholder = "Buscar…",
  emptyText = "Nada encontrado.",
  disabled,
  className,
  semValorSelecionado,
  name,
  required,
  ...rest
}: Props) {
  const [interno, setInterno] = React.useState(defaultValue);
  const value = valorControlado ?? interno;
  const gatilho = React.useRef<HTMLButtonElement>(null);
  const [open, setOpen] = React.useState(false);
  const [busca, setBusca] = React.useState("");
  // Guardada por VALOR, não por posição: se o catálogo recarregar com a lista
  // aberta, o Enter não cai na opção que passou a ocupar o mesmo lugar.
  const [ativo, setAtivo] = React.useState<string | null>(null);
  const listaId = React.useId();
  const jaConfirmou = React.useRef(false);

  const visiveis = React.useMemo(() => filtrarOrdenado(options, busca), [options, busca]);
  const selecionada = semValorSelecionado ? undefined : options.find((o) => o.value === value);

  const indiceAtivo = visiveis.findIndex((o) => o.value === ativo && !o.disabled);

  const aoMudarAbertura = (abrir: boolean) => {
    setOpen(abrir);
    setBusca("");
    if (!abrir) return;
    jaConfirmou.current = false;
    // Abre sobre a opção já escolhida; sem escolha, sem opção ativa — um Enter
    // logo após abrir não troca o valor nem executa nada.
    setAtivo(selecionada?.value ?? null);
  };

  const pesquisar = (texto: string) => {
    setBusca(texto);
    setAtivo(
      texto.trim()
        ? (filtrarOrdenado(options, texto).find((o) => !o.disabled)?.value ?? null)
        : (selecionada?.value ?? null),
    );
  };

  const percorrer = (passo: 1 | -1) => {
    let i = indiceAtivo + passo;
    while (visiveis[i]?.disabled) i += passo;
    const proxima = visiveis[i];
    if (proxima) setAtivo(proxima.value);
  };

  const escolher = (o: OpcaoDoCombobox | undefined) => {
    // `jaConfirmou`: a lista segue no DOM durante a animação de saída, e o segundo
    // clique de um duplo clique confirmaria de novo.
    if (!o || o.disabled || jaConfirmou.current) return;
    jaConfirmou.current = true;
    if (valorControlado === undefined) setInterno(o.value);
    onValueChange?.(o.value);
    setOpen(false);
    setBusca("");
  };

  const aoTeclar = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      percorrer(1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      percorrer(-1);
    } else if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      // Enter segurado desde a abertura chega aqui como repetição.
      if (!e.repeat) escolher(visiveis[indiceAtivo]);
    }
  };

  return (
    <Popover open={open} onOpenChange={aoMudarAbertura}>
      <PopoverTrigger asChild>
        <button
          ref={gatilho}
          type="button"
          role="combobox"
          id={rest.id}
          data-testid={rest["data-testid"]}
          data-value={value}
          aria-expanded={open}
          aria-controls={open ? listaId : undefined}
          aria-label={rest["aria-label"]}
          aria-labelledby={rest["aria-labelledby"]}
          aria-describedby={rest["aria-describedby"]}
          aria-invalid={rest["aria-invalid"]}
          aria-required={required || undefined}
          disabled={disabled}
          data-placeholder={selecionada ? undefined : ""}
          className={cn("es-select", className)}
        >
          <span className={selecionada?.cor ? "flex min-w-0 items-center gap-2" : undefined}>
            {selecionada?.cor ? (
              <i aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: selecionada.cor }} />
            ) : null}
            <span className="truncate">{selecionada?.label ?? placeholder}</span>
          </span>
          <ChevronDown aria-hidden />
        </button>
      </PopoverTrigger>
      {/* Leva a escolha no envio do formulário e a obrigatoriedade à validação do
          navegador, como o select nativo. Fica DEPOIS do gatilho para que `<label>`
          continue apontando para o botão. */}
      {name || required ? (
        <input
          tabIndex={-1}
          aria-hidden
          autoComplete="off"
          name={name}
          required={required}
          disabled={disabled}
          value={value}
          onChange={() => {}}
          onInvalid={() => gatilho.current?.focus()}
          className="pointer-events-none absolute size-px opacity-0"
        />
      ) : null}
      {/* Altura e largura limitadas ao que o Radix mediu de espaço livre: perto da
          borda, ou com o teclado do celular aberto, quem encolhe é a lista. */}
      <PopoverContent
        align="start"
        className="flex max-h-(--radix-popover-content-available-height) w-(--radix-popover-trigger-width) max-w-(--radix-popover-content-available-width) min-w-64 flex-col overflow-hidden border-(--ui-overlay-border) bg-(--ui-overlay-bg) p-0 shadow-(--ui-overlay-shadow)"
      >
        <input
          autoFocus
          value={busca}
          onChange={(e) => pesquisar(e.target.value)}
          onKeyDown={aoTeclar}
          placeholder={searchPlaceholder}
          aria-label={searchPlaceholder}
          aria-controls={listaId}
          aria-activedescendant={indiceAtivo >= 0 ? `${listaId}-${indiceAtivo}` : undefined}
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
                    id={`${listaId}-${i}`}
                    ref={i === indiceAtivo ? manterNaLista : undefined}
                    role="option"
                    aria-selected={o.value === value}
                    aria-disabled={o.disabled || undefined}
                    // `move`, não `enter`: a lista que rola sob o ponteiro parado não troca a opção ativa.
                    onMouseMove={() => !o.disabled && setAtivo(o.value)}
                    onClick={() => escolher(o)}
                    data-value={o.value}
                    data-active={i === indiceAtivo || undefined}
                    className="es-option"
                  >
                    <span className="es-option-content">
                      <span className="es-option-label">
                        {o.cor ? (
                          <i aria-hidden className="mr-2 inline-block size-2.5 rounded-full align-middle" style={{ backgroundColor: o.cor }} />
                        ) : null}
                        {o.label}
                      </span>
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
