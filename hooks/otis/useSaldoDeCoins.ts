"use client";
import { useQuery } from "@tanstack/react-query";

import { apiClient } from "@/lib/api/client";

export interface SaldoDeCoins {
  total: number;
  franquia_concedida: number;
}

export const saldoDeCoinsQueryKey = ["otis", "saldo"] as const;

/**
 * O saldo do chip do topo. Relê a cada minuto e ao voltar para a aba: o saldo cai
 * enquanto a equipe atende, e quem deixa a aba aberta não pode ver um número velho.
 * Erro é silencioso: sem dado o chip não aparece, e o toast de erro de uma leitura
 * de enfeite seria pior que o enfeite faltando.
 */
export function useSaldoDeCoins(habilitado: boolean) {
  return useQuery({
    queryKey: saldoDeCoinsQueryKey,
    enabled: habilitado,
    queryFn: async () => {
      const res = await apiClient.get<{ data: { saldo: SaldoDeCoins | null } }>("/api/v1/otis/saldo");
      return res.data.saldo;
    },
    staleTime: 30_000,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    retry: 1,
  });
}
