/** Como a tela diz o estado de uma execução de roteiro. */
import type { StatusDaExecucao } from "./schema";

type Tom = "info" | "neutral";

const STATUS: Record<StatusDaExecucao, { rotulo: string; tom: Tom }> = {
  collecting: { rotulo: "Coletando respostas do roteiro", tom: "info" },
  completed: { rotulo: "Concluído", tom: "neutral" },
  cancelled: { rotulo: "Cancelado", tom: "neutral" },
};

export function rotuloDaExecucao(status: string, t: (texto: string) => string = (texto) => texto): string {
  return t(STATUS[status as StatusDaExecucao]?.rotulo ?? status);
}

export function tomDaExecucao(status: string): Tom {
  return STATUS[status as StatusDaExecucao]?.tom ?? "neutral";
}
