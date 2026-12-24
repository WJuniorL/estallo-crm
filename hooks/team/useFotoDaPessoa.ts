"use client";
import { useAssignableMembers } from "@/hooks/inbox/useAssignableMembers";

/** A foto de quem é da equipe; `null` = mostrar as iniciais. Uma consulta só, em cache. */
export function useFotoDaPessoa(userId: string | null | undefined): string | null {
  const { data } = useAssignableMembers(Boolean(userId));
  return data?.find((m) => m.user_id === userId)?.avatar_url ?? null;
}
