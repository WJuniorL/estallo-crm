/** O que o dono edita em /admin/cobranca e o seed dos planos não pode desfazer calado. */
const EDITAVEIS = [
  "franquia_coins",
  "max_passos_agente",
  "max_mensagens_historico",
  "max_tokens_historico",
  "max_trechos_base",
] as const;

type Editaveis = Record<(typeof EDITAVEIS)[number], number | null>;

/**
 * Tira da linha do catálogo o que o banco tem diferente: valor preenchido, ou
 * vazio num plano que alguém editou pela tela (`updated_by`). `mantidos` é o que
 * o script imprime.
 */
export function preservarEdicoes<L extends Record<(typeof EDITAVEIS)[number], number>>(
  linha: L,
  atual: (Editaveis & { updated_by: string | null }) | undefined,
): { dados: Partial<L>; mantidos: string[] } {
  const dados: Partial<L> = { ...linha };
  const mantidos: string[] = [];
  if (atual) {
    for (const campo of EDITAVEIS) {
      const noBanco = atual[campo];
      if (noBanco === linha[campo] || (noBanco === null && !atual.updated_by)) continue;
      delete dados[campo];
      mantidos.push(`${campo} = ${noBanco ?? "vazio"} (catálogo: ${linha[campo]})`);
    }
  }
  return { dados, mantidos };
}
