"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { showApiError } from "@/components/feedback/ApiErrorToast";
import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";
import type { Roteiro, StatusDoRoteiro } from "@/lib/roteiros/schema";

export interface RoteiroNaLista {
  id: string;
  name: string;
  status: StatusDoRoteiro;
  active_version_id: string | null;
  updated_at: string;
}

export interface RoteiroCompleto extends RoteiroNaLista {
  draft: Roteiro;
  created_at: string;
}

export const roteirosQueryKey = ["roteiros"] as const;

export function useRoteiros(opts?: { initialData?: RoteiroNaLista[]; enabled?: boolean }) {
  return useQuery({
    queryKey: [...roteirosQueryKey, "list"],
    queryFn: async () => (await apiClient.get<{ data: RoteiroNaLista[] }>("/api/v1/ai/roteiros")).data,
    ...(opts?.initialData !== undefined ? { initialData: opts.initialData } : {}),
    enabled: opts?.enabled ?? true,
  });
}

export function useCriarRoteiro() {
  const t = useT();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (name: string) =>
      (await apiClient.post<{ data: RoteiroNaLista }>("/api/v1/ai/roteiros", { name })).data,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: roteirosQueryKey });
      toast.success(t("Roteiro criado."));
    },
    onError: (err) => showApiError(err),
  });
}

export function useAlterarRoteiro(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (patch: { name?: string; draft?: Roteiro; status?: "active" | "disabled" }) =>
      (await apiClient.patch<{ data: RoteiroCompleto }>(`/api/v1/ai/roteiros/${id}`, patch)).data,
    onSuccess: () => void qc.invalidateQueries({ queryKey: roteirosQueryKey }),
    onError: (err) => showApiError(err),
  });
}

export function usePublicarRoteiro(id: string) {
  const t = useT();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () =>
      (await apiClient.post<{ data: { version_id: string } }>(`/api/v1/ai/roteiros/${id}/publish`, {})).data,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: roteirosQueryKey });
      toast.success(t("Roteiro publicado."));
    },
    onError: (err) => showApiError(err),
  });
}

export function useApagarRoteiro() {
  const t = useT();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => apiClient.delete(`/api/v1/ai/roteiros/${id}`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: roteirosQueryKey });
      toast.success(t("Roteiro apagado."));
    },
    onError: (err) => showApiError(err),
  });
}
