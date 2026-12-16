"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { showApiError } from "@/components/feedback/ApiErrorToast";
import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";

export interface RetornoAgendado {
  id: string;
  contact_id: string;
  contact_name: string;
  next_run_at: string;
  reason: string | null;
}

const chave = ["automations", "retornos"] as const;

export function useRetornosAgendados() {
  return useQuery({
    queryKey: chave,
    queryFn: async () => (await apiClient.get<{ data: RetornoAgendado[] }>("/api/v1/automations/retornos")).data,
  });
}

export function useCancelarRetorno() {
  const t = useT();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => apiClient.post(`/api/v1/ai/followups/promises/${id}/cancel`, {}),
    onSuccess: () => {
      toast.success(t("Retorno cancelado."));
      void qc.invalidateQueries({ queryKey: chave });
    },
    onError: (e) => showApiError(e),
  });
}
