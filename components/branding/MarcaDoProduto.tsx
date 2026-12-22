import { LOGOTIPO, SIMBOLO } from "@/lib/branding/desenho";
import { cn } from "@/lib/utils";

type Props = { readonly nome: string; readonly className?: string; readonly decorativo?: boolean };

/**
 * Cores do desenho por tema (fundo claro / fundo escuro), do kit Estallo (identidade refinada).
 * O Tailwind só gera utilitário para hex LITERAL no fonte, então os valores se
 * repetem aqui; `tests/unit/marca-do-produto.test.tsx` confere contra
 * `CORES_DA_MARCA`. Barras em Lima só aparecem sobre fundo escuro.
 */
export const CLASSES_DE_COR = {
  simbolo: "marca-principal fill-[#435f00] dark:fill-[#acfa04]",
  raio: "marca-raio fill-[#acfa04] dark:fill-[#435f00]",
  nome: "marca-nome fill-[#01000f] dark:fill-[#ffffff]",
  sufixo: "marca-sufixo fill-[#57576c] dark:fill-[#c5c5d7]",
} as const;

function acessibilidade(nome: string, decorativo: boolean) {
  return decorativo
    ? ({ "aria-hidden": true } as const)
    : ({ role: "img", "aria-label": nome } as const);
}

function corDoTraco(papel: string) {
  return papel === "principal"
    ? CLASSES_DE_COR.simbolo
    : papel === "raio"
      ? CLASSES_DE_COR.raio
      : CLASSES_DE_COR.nome;
}

/** Símbolo oficial compartilhado com onboarding e ícones do aplicativo. */
export function SimboloDoProduto({ nome, className, decorativo = false }: Props) {
  return (
    <svg
      viewBox={SIMBOLO.viewBox}
      className={cn("shrink-0", className)}
      {...acessibilidade(nome, decorativo)}
    >
      <g transform={SIMBOLO.transform}>
        {SIMBOLO.paths.map((traco, indice) => (
          <path key={indice} d={traco.d} className={corDoTraco(traco.papel)} />
        ))}
      </g>
    </svg>
  );
}

/** Assinatura oficial com o descritor da categoria, servida pelo próprio aplicativo. */
export function LogotipoDoProduto({ nome, className, decorativo = false }: Props) {
  return (
    <svg
      viewBox="0 0 1500 335"
      className={cn("shrink-0", className)}
      {...acessibilidade(nome, decorativo)}
    >
      <title>{nome}</title>
      <g transform={LOGOTIPO.transformSimbolo}>
        {SIMBOLO.paths.map((traco, indice) => (
          <path key={indice} d={traco.d} className={corDoTraco(traco.papel)} />
        ))}
      </g>
      <g transform={LOGOTIPO.transformNome} fillRule="evenodd">
        {LOGOTIPO.paths.map((traco, indice) => (
          <path key={indice} d={traco.d} className={corDoTraco(traco.papel)} />
        ))}
      </g>
      <text x="1195" y="266" fontSize="120" fontWeight="600" className={CLASSES_DE_COR.sufixo}>
        CRM
      </text>
    </svg>
  );
}
