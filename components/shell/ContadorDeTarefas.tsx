"use client";

import { useQuery } from "@tanstack/react-query";

import { useAuth } from "@/hooks/auth/AuthProvider";
import { useT } from "@/hooks/i18n/useT";
import { CHAVE_TAREFAS_ATRASADAS } from "@/hooks/tasks/useTasks";
import { apiClient } from "@/lib/api/client";
import { cn } from "@/lib/utils";

/**
 * Quantas tarefas ATRASADAS são de quem está logado — o sinal ao lado de
 * "Tarefas" no menu. Zero não desenha nada: um número que nunca some ensina a
 * ignorar o número. Consulta leve (contagem) a cada minuto; as mutações de
 * tarefa invalidam a chave, então concluir uma apaga o sinal na hora.
 */
export function ContadorDeTarefas({ compacto }: { compacto: boolean }) {
  const t = useT();
  const { activeOrg } = useAuth();
  const orgId = activeOrg?.orgId ?? null;
  const { data } = useQuery({
    queryKey: [...CHAVE_TAREFAS_ATRASADAS, orgId],
    enabled: !!orgId,
    refetchInterval: 60_000,
    staleTime: 30_000,
    queryFn: () =>
      apiClient.get<{ data: { atrasadas: number } }>("/api/v1/tasks/atrasadas").then((r) => r.data.atrasadas),
  });
  if (!data) return null;
  const rotulo = data === 1 ? t("1 tarefa atrasada") : `${data} ${t("tarefas atrasadas")}`;
  return (
    <span
      data-testid="contador-de-tarefas"
      aria-label={rotulo}
      title={rotulo}
      className={cn("contador-badge", compacto ? "contador-badge-ponto absolute top-1 right-1" : "ml-auto")}
    >
      {compacto ? null : data}
    </span>
  );
}
