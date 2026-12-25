"use client";

import { useState } from "react";

import { SegmentedControl } from "@/components/ui/segmented-control";
import { useT } from "@/hooks/i18n/useT";
import { copyToClipboard } from "@/lib/clipboard";
import { Check, Copy } from "@/lib/ui/icons";

/** Um trecho de código com botão de copiar. Com mais de uma versão, a pessoa escolhe a linguagem. */
export function BlocoDeCodigo({
  rotulo,
  versoes,
}: {
  /** Nome do trecho para leitor de tela, já traduzido. */
  rotulo: string;
  versoes: readonly { nome: string; codigo: string }[];
}) {
  const t = useT();
  const [nome, setNome] = useState(versoes[0]!.nome);
  const [copiado, setCopiado] = useState(false);
  const { codigo } = versoes.find((v) => v.nome === nome)!;

  return (
    <figure aria-label={rotulo} className="overflow-hidden rounded-[10px] border bg-card">
      <figcaption className="flex min-h-11 flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5">
        {versoes.length > 1 ? (
          <SegmentedControl
            ariaLabel={rotulo}
            value={nome}
            onValueChange={setNome}
            options={versoes.map((v) => ({ value: v.nome, label: v.nome }))}
          />
        ) : (
          <span className="text-[13px] font-semibold">{nome}</span>
        )}
        <button
          type="button"
          className="inline-flex min-h-8 items-center gap-1.5 rounded-md px-2 text-[13px] font-medium text-muted-foreground hover:bg-(--ui-hover-bg) hover:text-foreground"
          onClick={() => {
            void copyToClipboard(codigo).then((ok) => {
              if (!ok) return;
              setCopiado(true);
              setTimeout(() => setCopiado(false), 2000);
            });
          }}
        >
          {copiado ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
          <span aria-live="polite">{copiado ? t("Copiado") : t("Copiar")}</span>
        </button>
      </figcaption>
      {/* O foco no trecho deixa quem usa teclado rolar o código para o lado. */}
      <pre tabIndex={0} className="overflow-x-auto p-4 font-mono text-[13px] leading-6">
        <code>{codigo}</code>
      </pre>
    </figure>
  );
}
