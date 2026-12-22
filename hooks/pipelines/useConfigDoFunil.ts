"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiClient } from "@/lib/api/client";
import type { ConfigDoFunil } from "@/lib/pipelines/config-do-funil";
import type { ConfigLida } from "@/app/app/settings/tenant/pipelines/_estado";

/**
 * Leitura e gravação da configuração COMPLETA de um funil (tela Configurações › Funis, v8).
 *
 * ⚠️ A LEITURA É SEMPRE FRESCA (`staleTime: 0`, sem refetch no foco): o rascunho da tela nasce
 * dela e a revisão que ela traz é o que o PUT confere. Ler de cache velho e gravar por cima da
 * edição de outra pessoa é exatamente o que a revisão otimista existe para impedir.
 */
export const chaveDaConfig = (pipelineId: string) => ["config-do-funil", pipelineId] as const;

export function useConfigDoFunil(pipelineId: string | null) {
  return useQuery({
    queryKey: chaveDaConfig(pipelineId ?? "nenhum"),
    enabled: pipelineId !== null,
    staleTime: 0,
    gcTime: 30_000,
    refetchOnWindowFocus: false,
    queryFn: () =>
      apiClient
        .get<{ data: ConfigLida }>(`/api/v1/pipelines/${encodeURIComponent(pipelineId!)}/config`)
        .then((r) => r.data),
  });
}

export function useSalvarConfig(pipelineId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (corpo: ConfigDoFunil) =>
      apiClient
        .put<{ data: { revision: string; ids: Record<string, string>; leads_transferidos: number } }>(
          `/api/v1/pipelines/${encodeURIComponent(pipelineId)}/config`,
          corpo,
        )
        .then((r) => r.data),
    onSettled: () => {
      // O funil gravado e os destinos de outros funis (contagens/etapas) mudaram.
      void qc.invalidateQueries({ queryKey: ["config-do-funil"] });
      void qc.invalidateQueries({ queryKey: ["agent-mapping"] });
      void qc.invalidateQueries({ queryKey: ["stage-win-rates"] });
    },
  });
}
