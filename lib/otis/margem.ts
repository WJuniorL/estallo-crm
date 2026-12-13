/**
 * Consumo, recargas, custo e margem de uma organização no período, para o painel
 * da plataforma. Onde falta dado o campo é `null` ("não medido"), nunca zero.
 *
 * A margem soma recargas pagas e o equivalente mensal do plano ativo.
 */
export const CAMBIO_PADRAO = 5.4;

/** Uma linha de `fn_admin_otis_uso`. */
export interface LinhaDoUso {
  coins_consumidos: number;
  coins_assistente: number;
  chamadas: number;
  chamadas_sem_custo: number;
  custo_cents: number;
  custo_assistente_cents: number;
  coins_vendidos: number;
  recargas_cents: number;
  recargas_sem_valor: number;
  mensalidade_brl_cents: number;
}

export interface OtisDaOrganizacao {
  coins_consumidos: number;
  coins_assistente: number;
  coins_vendidos: number;
  /** Centavos de real pagos em recarga. */
  recargas_brl_cents: number | null;
  /** Mensalidade equivalente do plano ativo em centavos de real. */
  mensalidade_brl_cents: number;
  /** Centavos de dólar cobrados pelo provedor. */
  custo_usd_cents: number | null;
  custo_assistente_usd_cents: number;
  chamadas_sem_custo: number;
  margem_brl_cents: number | null;
}

/** `linha` ausente = nenhum consumo nem recarga no período: zeros medidos. */
export function otisDaOrganizacao(linha: LinhaDoUso | undefined, cambio: number): OtisDaOrganizacao {
  const n = (v: number | undefined) => Number(v ?? 0);
  const chamadas = n(linha?.chamadas);
  const semCusto = n(linha?.chamadas_sem_custo);
  const custo = chamadas > 0 && semCusto === chamadas ? null : n(linha?.custo_cents);
  const recargas = n(linha?.recargas_sem_valor) > 0 ? null : n(linha?.recargas_cents);
  const mensalidade = n(linha?.mensalidade_brl_cents);
  return {
    coins_consumidos: n(linha?.coins_consumidos),
    coins_assistente: n(linha?.coins_assistente),
    coins_vendidos: n(linha?.coins_vendidos),
    recargas_brl_cents: recargas,
    mensalidade_brl_cents: mensalidade,
    custo_usd_cents: custo,
    custo_assistente_usd_cents: n(linha?.custo_assistente_cents),
    chamadas_sem_custo: semCusto,
    margem_brl_cents: custo === null || recargas === null ? null : Math.round(mensalidade + recargas - custo * cambio),
  };
}
