/**
 * Entrada no parcelamento: a tabela da loja só traz o preço cheio. O acréscimo
 * vale sobre o SALDO (à vista − entrada), na mesma proporção `total/preco_avista`
 * da linha. A conta é do servidor: modelo não calcula dinheiro.
 */
export function aplicarEntrada(
  linha: Record<string, unknown>,
  entrada: number,
): Record<string, unknown> {
  const avista = Number(linha.preco_avista);
  const total = Number(linha.total);
  const parcelas = Number(linha.parcelas);
  if (!(avista > entrada && total > 0 && parcelas > 0)) return linha;
  const financiado = Math.round(((avista - entrada) * total * 100) / avista) / 100;
  return {
    ...linha,
    com_entrada: {
      entrada: entrada.toFixed(2),
      saldo_sem_acrescimo: (avista - entrada).toFixed(2),
      valor_parcela: (Math.round((financiado * 100) / parcelas) / 100).toFixed(2),
      total_parcelado: financiado.toFixed(2),
      total_com_entrada: (financiado + entrada).toFixed(2),
    },
  };
}
