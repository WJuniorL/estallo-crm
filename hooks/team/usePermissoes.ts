"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { showApiError } from "@/components/feedback/ApiErrorToast";
import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";
import type { Role } from "@/lib/auth/types";
import { randomId } from "@/lib/random-id";
import type { Origem, PermissaoEfetiva, Permissoes, Recurso } from "@/lib/permissoes/efetiva";

export interface Departamento {
  id: string;
  name: string;
  permissions: Permissoes;
  members_count: number;
}

export interface PermissoesDoMembro {
  role: Role;
  department: { id: string; name: string } | null;
  department_permissions: Permissoes | null;
  overrides: Permissoes | null;
  effective: PermissaoEfetiva;
  origin: {
    recursos: Record<Recurso, { visibilidade: Origem; excluir: Origem; exportar: Origem }>;
    canais: Origem;
    funis: Origem;
  };
}

type ForaDoAlcance = { conversas: number; negocios: number } | null;

function avisarForaDoAlcance(t: (s: string) => string, fora: ForaDoAlcance | ForaDoAlcance[] | undefined) {
  const lista = (Array.isArray(fora) ? fora : [fora]).filter((f): f is NonNullable<ForaDoAlcance> => !!f);
  const total = lista.reduce((s, f) => s + f.conversas + f.negocios, 0);
  if (total > 0)
    toast.warning(
      `${total} ${t("item(ns) atribuído(s) saíram do alcance de quem os tem. O aviso está na Central para reatribuir.")}`,
    );
}

export function useDepartamentos(enabled = true) {
  return useQuery({
    queryKey: ["departments"],
    queryFn: async () => apiClient.get<{ data: Departamento[] }>("/api/v1/departments"),
    select: (r) => r.data,
    enabled,
  });
}

export function useSalvarDepartamento() {
  const qc = useQueryClient();
  const t = useT();
  return useMutation({
    mutationFn: async (d: { id?: string; name: string; permissions: Permissoes }) =>
      d.id
        ? apiClient.patch<{ data: Departamento & { itens_fora_do_alcance?: ForaDoAlcance[] } }>(
            `/api/v1/departments/${d.id}`,
            { name: d.name, permissions: d.permissions },
          )
        : apiClient.post<{ data: Departamento }>(
            "/api/v1/departments",
            { name: d.name, permissions: d.permissions },
            { idempotencyKey: randomId() },
          ),
    onSuccess: (r) => {
      toast.success(t("Departamento salvo."));
      avisarForaDoAlcance(t, (r.data as { itens_fora_do_alcance?: ForaDoAlcance[] }).itens_fora_do_alcance);
    },
    onError: (err) => showApiError(err),
    onSettled: () => qc.invalidateQueries({ queryKey: ["departments"] }),
  });
}

export function useExcluirDepartamento() {
  const qc = useQueryClient();
  const t = useT();
  return useMutation({
    mutationFn: async (id: string) => apiClient.delete(`/api/v1/departments/${id}`),
    onSuccess: () => toast.success(t("Departamento excluído.")),
    onError: (err) => showApiError(err),
    onSettled: () => qc.invalidateQueries({ queryKey: ["departments"] }),
  });
}

export function usePermissoesDoMembro(userId: string) {
  return useQuery({
    queryKey: ["team", "permissions", userId],
    queryFn: async () => apiClient.get<{ data: PermissoesDoMembro }>(`/api/v1/team/${userId}/permissions`),
    select: (r) => r.data,
  });
}

export function useSalvarPermissoesDoMembro(userId: string) {
  const qc = useQueryClient();
  const t = useT();
  return useMutation({
    mutationFn: async (corpo: { department_id?: string | null; overrides?: Permissoes | null }) =>
      apiClient.patch<{ data: PermissoesDoMembro & { itens_fora_do_alcance: ForaDoAlcance } }>(
        `/api/v1/team/${userId}/permissions`,
        corpo,
      ),
    onSuccess: (r) => {
      qc.setQueryData(["team", "permissions", userId], { data: r.data });
      toast.success(t("Permissões salvas."));
      avisarForaDoAlcance(t, r.data.itens_fora_do_alcance);
    },
    onError: (err) => showApiError(err),
    onSettled: () => qc.invalidateQueries({ queryKey: ["departments"] }),
  });
}
