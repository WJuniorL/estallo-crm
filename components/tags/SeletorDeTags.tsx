"use client";

import { useMemo, useRef, useState } from "react";

import { ChipDeEtiqueta } from "@/components/tags/ChipDeEtiqueta";
import { useEtiquetasDaEntidade } from "@/components/tags/CoresDasEtiquetas";
import { PontoDaEtiqueta } from "@/components/tags/PontoDaEtiqueta";
import { Input } from "@/components/ui/input";
import { useActiveOrg } from "@/hooks/auth/AuthProvider";
import { useContactTagVocabulary } from "@/hooks/contacts/useContactTagVocabulary";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { useT } from "@/hooks/i18n/useT";
import type { EntidadeDaEtiqueta } from "@/lib/tags/cor-da-etiqueta";
import { Plus, X } from "@/lib/ui/icons";
import { cn } from "@/lib/utils";

const MAXIMO = 20;

/**
 * Atribuir etiquetas a um contato ou a uma oportunidade (Estallo, 0659): o campo
 * oferece as etiquetas CADASTRADAS daquela entidade (tela Tags), com a cor, e
 * permite criar uma nova ali mesmo — ela grava no registro e aparece na tela de
 * Tags como "em uso", sem cor, até alguém cadastrá-la.
 *
 * Controlado: quem usa decide quando gravar (o editor do contato grava a cada
 * mudança; o formulário do negócio, no "Salvar").
 */
export function SeletorDeTags({
  entidade,
  valor,
  onChange,
  normalizar = (bruto) => bruto.trim(),
  disabled,
  rotulo,
  tamanho = "compacto",
}: {
  entidade: EntidadeDaEtiqueta;
  valor: string[];
  onChange: (proximas: string[]) => void;
  /** A forma gravada (o contato grava minúsculo; o negócio, como digitado). */
  normalizar?: (bruto: string) => string;
  disabled?: boolean;
  rotulo: string;
  /** "compacto" nos painéis apertados (Inbox, negócio); "normal" nos formulários, com a altura dos outros campos. */
  tamanho?: "compacto" | "normal";
}) {
  const t = useT();
  const cadastroRegistrado = useEtiquetasDaEntidade(entidade);
  // Contato: além das etiquetas CADASTRADAS, as que já estão EM USO nos contatos da organização — sem isto
  // quem nunca cadastrou etiqueta clicava no campo e não via nenhuma sugestão.
  const orgId = useActiveOrg()?.orgId ?? null;
  const emUso = useContactTagVocabulary(entidade === "contact" ? orgId : null);
  const cadastro = useMemo(() => {
    const nomes = new Set(cadastroRegistrado.map((e) => e.tag.toLowerCase()));
    const extras = (entidade === "contact" ? (emUso.data ?? []) : [])
      .filter((tag) => !nomes.has(tag.toLowerCase()))
      .map((tag) => ({ tag }) as (typeof cadastroRegistrado)[number]);
    return [...cadastroRegistrado, ...extras];
  }, [cadastroRegistrado, emUso.data, entidade]);
  const [texto, setTexto] = useState("");
  const [aberto, setAberto] = useState(false);
  const campo = useRef<HTMLInputElement>(null);

  const jaTem = new Set(valor.map((v) => v.trim().toLowerCase()));
  const termo = texto.trim().toLowerCase();
  const opcoes = cadastro
    .filter((e) => !jaTem.has(e.tag.toLowerCase()))
    .filter((e) => !termo || e.tag.toLowerCase().includes(termo))
    .slice(0, 8);
  const podeCriar =
    termo !== "" && !jaTem.has(termo) && !cadastro.some((e) => e.tag.toLowerCase() === termo);
  const cheio = valor.length >= MAXIMO;

  function adicionar(nome: string) {
    const tag = normalizar(nome);
    if (!tag || jaTem.has(tag.toLowerCase()) || cheio) return;
    onChange([...valor, tag]);
    setTexto("");
  }

  return (
    <div className="space-y-1.5">
      {valor.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {valor.map((tag) => (
            <ChipDeEtiqueta
              key={tag}
              tag={tag}
              entidade={entidade}
              className="h-5 gap-1 px-1.5 text-[12px]"
            >
              <button
                type="button"
                onClick={() => onChange(valor.filter((v) => v !== tag))}
                disabled={disabled}
                aria-label={`${t("Remover tag")} ${tag}`}
                className="rounded-sm opacity-70 hover:opacity-100"
              >
                <X size={10} weight="bold" aria-hidden />
              </button>
            </ChipDeEtiqueta>
          ))}
        </div>
      )}
      {/* A lista sai num PORTAL: dentro do card recolhível (`overflow-hidden`),
          do painel do Inbox ou de um Dialog, um `absolute` era cortado. */}
      <Popover
        open={aberto && !disabled && (opcoes.length > 0 || podeCriar)}
        onOpenChange={setAberto}
      >
        <PopoverAnchor asChild>
          <Input
            ref={campo}
            value={texto}
            onChange={(e) => {
              setTexto(e.target.value);
              setAberto(true);
            }}
            onFocus={() => setAberto(true)}
            // O clique numa opção acontece antes do blur fechar a lista.
            onBlur={() => setTimeout(() => setAberto(false), 120)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (opcoes[0] && (!podeCriar || opcoes[0].tag.toLowerCase() === termo))
                  adicionar(opcoes[0].tag);
                else if (podeCriar) adicionar(texto);
              }
              if (e.key === "Escape") setAberto(false);
            }}
            placeholder={cheio ? t("Limite de 20 tags") : t("Buscar ou criar tag…")}
            disabled={disabled || cheio}
            maxLength={60}
            aria-label={rotulo}
            className={tamanho === "compacto" ? "h-8 text-xs" : undefined}
          />
        </PopoverAnchor>
        <PopoverContent
          align="start"
          // O foco fica no campo: quem digita continua digitando.
          onOpenAutoFocus={(e) => e.preventDefault()}
          onCloseAutoFocus={(e) => e.preventDefault()}
          // Clicar no próprio campo não conta como "fora".
          onInteractOutside={(e) => {
            if (e.target instanceof Node && campo.current?.contains(e.target)) e.preventDefault();
          }}
          className="w-(--radix-popper-anchor-width) p-1 text-xs"
        >
          <ul
            role="listbox"
            aria-label={t("Sugestões de tags")}
            className="max-h-56 overflow-y-auto"
          >
            {opcoes.map((e) => (
              <li key={e.tag}>
                <button
                  type="button"
                  role="option"
                  aria-selected={false}
                  onMouseDown={(ev) => ev.preventDefault()}
                  onClick={() => adicionar(e.tag)}
                  className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left hover:bg-muted"
                >
                  <PontoDaEtiqueta tag={e.tag} />
                  <span className="truncate">{e.tag}</span>
                </button>
              </li>
            ))}
            {podeCriar && (
              <li>
                <button
                  type="button"
                  role="option"
                  aria-selected={false}
                  onMouseDown={(ev) => ev.preventDefault()}
                  onClick={() => adicionar(texto)}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-accent-text hover:bg-muted",
                    opcoes.length > 0 && "border-t border-border",
                  )}
                >
                  <Plus size={12} weight="bold" aria-hidden />
                  {t("Criar")} «{texto.trim()}»
                </button>
              </li>
            )}
          </ul>
        </PopoverContent>
      </Popover>
    </div>
  );
}
