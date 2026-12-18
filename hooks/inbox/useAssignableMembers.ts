"use client";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api/client";

export interface AssignableMember {
  user_id: string;
  role: string;
  full_name: string | null;
  avatar_url?: string | null;
}

/**
 * G3-01: destinos válidos de transferência (membros ativos agent+ da org). Com `canalId`, só quem atende por aquele
 * número (spec 23: departamento ou ajuste pode limitar os canais de uma pessoa).
 */
export function useAssignableMembers(enabled: boolean, canalId?: string) {
  return useQuery({
    queryKey: ["team", "assignable", canalId ?? null],
    queryFn: async () =>
      apiClient.get<{ data: AssignableMember[] }>(
        canalId ? `/api/v1/team/assignable?canal_id=${encodeURIComponent(canalId)}` : "/api/v1/team/assignable",
      ),
    enabled,
    staleTime: 60_000,
    select: (res) => res.data,
  });
}
