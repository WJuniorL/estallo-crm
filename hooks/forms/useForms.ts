"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { showApiError } from "@/components/feedback/ApiErrorToast";
import { apiClient } from "@/lib/api/client";
import type { Formulario, FormularioInput } from "@/lib/forms/definicao";

const CHAVE = ["forms"];

export function useForms() {
  return useQuery({
    queryKey: CHAVE,
    queryFn: async () => (await apiClient.get<{ data: Formulario[] }>("/api/v1/forms")).data,
    staleTime: 15_000,
  });
}

export function useForm(id: string | null) {
  return useQuery({
    queryKey: [...CHAVE, id],
    queryFn: async () => (await apiClient.get<{ data: Formulario }>(`/api/v1/forms/${id}`)).data,
    enabled: !!id,
  });
}

/** Cria (sem `id`) ou grava. Quem chama trata o erro: a tela marca o campo em vez de abrir um aviso. */
export function useSaveForm() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input }: { id: string | null; input: FormularioInput }) =>
      (id
        ? await apiClient.patch<{ data: Formulario }>(`/api/v1/forms/${id}`, input)
        : await apiClient.post<{ data: Formulario }>("/api/v1/forms", input)
      ).data,
    onSuccess: (form) => {
      qc.setQueryData([...CHAVE, form.id], form);
      void qc.invalidateQueries({ queryKey: CHAVE, exact: true });
    },
  });
}

export function useDeleteForm() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient.delete(`/api/v1/forms/${id}`),
    onError: showApiError,
    onSuccess: () => void qc.invalidateQueries({ queryKey: CHAVE }),
  });
}
