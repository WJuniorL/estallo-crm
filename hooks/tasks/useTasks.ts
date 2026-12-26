"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiClient } from "@/lib/api/client";
import { ApiError } from "@/lib/api/types";
import {
  proximoEstadoAoAlternar,
  type EdicaoDaTarefa,
  type NovaTarefa,
  type SituacaoDaTarefa,
  type Tarefa,
} from "@/lib/tarefas/tipos";

/**
 * As tarefas da organização, com as três mutações que a tela dispara.
 *
 * Extraído do PR #418 (@clinicacentrodosorrisosc-code). O `refetchInterval` do
 * original saiu: recarregar a lista inteira a cada 30 s custa uma consulta por
 * aba aberta o dia inteiro para dado que só muda quando alguém desta mesma aba
 * mexe. As mutações já invalidam a chave — o que faltava era a volta ao foco,
 * que cobre o caso real de duas pessoas do time editando ao mesmo tempo.
 */
const BASE = "/api/v1/tasks";
const CHAVE = ["crm_tasks"] as const;
/** A contagem do menu (`ContadorDeTarefas`). Chave à parte: o formato não é o da lista. */
export const CHAVE_TAREFAS_ATRASADAS = ["tarefas-atrasadas"] as const;

export interface FiltrosDeTarefa {
  status?: string;
  priority?: string;
  lead_id?: string;
  contact_id?: string;
  /** As tarefas do contato E as de todos os negócios dele (painel do Inbox). */
  do_contato?: string;
  /** `true` = só o que ainda pede ação (pendente ou em andamento). */
  aberto?: boolean;
}

export interface OpcoesDeTarefas {
  /** `false` segura a consulta — o dossiê fechado não precisa das tarefas dele. */
  enabled?: boolean;
}

async function leJson<T>(res: Response, oQueFalhou: string): Promise<T> {
  if (!res.ok) {
    // A mensagem do servidor quando ela existe: `fail()` nomeia o campo
    // recusado, e engolir isso deixaria a tela dizendo "erro" sobre um título
    // vazio que o usuário consegue consertar sozinho.
    const corpo = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    throw new Error(corpo?.error?.message ?? oQueFalhou);
  }
  const json = (await res.json()) as { data: T };
  return json.data;
}

export function useTasks(filtros: FiltrosDeTarefa = {}, opcoes: OpcoesDeTarefas = {}) {
  const queryClient = useQueryClient();

  const params = new URLSearchParams();
  if (filtros.status) params.set("status", filtros.status);
  if (filtros.priority) params.set("priority", filtros.priority);
  if (filtros.lead_id) params.set("lead_id", filtros.lead_id);
  if (filtros.contact_id) params.set("contact_id", filtros.contact_id);
  if (filtros.do_contato) params.set("do_contato", filtros.do_contato);
  if (filtros.aberto) params.set("aberto", "true");
  const qs = params.toString();

  const query = useQuery({
    queryKey: [...CHAVE, qs],
    queryFn: async () =>
      (await apiClient.get<{ data: { tasks: Tarefa[] } }>(qs ? `${BASE}?${qs}` : BASE)).data,
    // Servidor trocando de versão devolve erro por alguns segundos: o `fetch` cru daqui
    // desistia no primeiro e a lista ficava em erro (26/12/2026). Recusa (4xx) não se repete,
    // e prazo estourado também não — o `apiClient` já esperou três vezes.
    retry: (tentativas, erro) =>
      tentativas < 3 &&
      (erro instanceof ApiError ? erro.status >= 500 : erro.name !== "TimeoutError"),
    staleTime: 10_000,
    refetchOnWindowFocus: true,
    enabled: opcoes.enabled ?? true,
  });

  // O QUADRO também: o card mostra o selo das tarefas do negócio, e quem cria
  // ou conclui uma tarefa pelo dossiê precisa ver o selo mudar ao fechar o
  // painel — senão o card segue dizendo "1 atrasada" sobre o que já foi feito.
  // O prefixo `["board"]` alcança todo quadro em cache: a tarefa não sabe em
  // qual funil o negócio está agora.
  const invalidar = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: CHAVE }),
      queryClient.invalidateQueries({ queryKey: ["board"] }),
      queryClient.invalidateQueries({ queryKey: CHAVE_TAREFAS_ATRASADAS }),
    ]);

  const criar = useMutation({
    mutationFn: async (entrada: NovaTarefa) => {
      const res = await fetch(BASE, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(entrada),
      });
      return leJson<{ task: Tarefa }>(res, "Não foi possível criar a tarefa.");
    },
    onSuccess: invalidar,
  });

  const editar = useMutation({
    mutationFn: async ({ id, entrada }: { id: string; entrada: EdicaoDaTarefa }) => {
      const res = await fetch(`${BASE}/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(entrada),
      });
      return leJson<{ task: Tarefa }>(res, "Não foi possível salvar a tarefa.");
    },
    onSuccess: invalidar,
  });

  const apagar = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`${BASE}/${id}`, { method: "DELETE" });
      return leJson<{ deleted: boolean }>(res, "Não foi possível apagar a tarefa.");
    },
    onSuccess: invalidar,
  });

  return {
    tarefas: query.data?.tasks ?? [],
    carregando: query.isLoading,
    falhou: query.isError,
    recarregar: invalidar,
    criarTarefa: (entrada: NovaTarefa) => criar.mutateAsync(entrada),
    editarTarefa: (id: string, entrada: EdicaoDaTarefa) => editarOtimista(id, entrada),
    apagarTarefa: (id: string) => apagar.mutateAsync(id),
    // A MESMA regra da caixa da lista: `cancelled` reabre para `pending`
    // (#2549), nunca para `done`.
    alternarConcluida: (tarefa: Tarefa) =>
      mudarSituacao(tarefa, proximoEstadoAoAlternar(tarefa.status)),
    /** O arraste entre colunas do quadro de Tarefas. */
    mudarSituacao: (tarefa: Tarefa, status: SituacaoDaTarefa) => mudarSituacao(tarefa, status),
  };

  function mudarSituacao(tarefa: Tarefa, status: SituacaoDaTarefa) {
    return editarOtimista(tarefa.id, { status });
  }

  // OTIMISTA (30/10/2026; edição inteira desde 21/11/2026): o card muda na
  // hora em TODA lista em cache (quadro, calendário, dossiê do lead); erro relê
  // (desfaz) e o erro segue para quem chamou avisar. O sucesso relê também
  // (`invalidar` do `editar`): a tela mostra o que o banco gravou.
  // ponytail: os objetos aninhados (`lead`) só se atualizam na releitura.
  async function editarOtimista(id: string, entrada: EdicaoDaTarefa) {
    queryClient.setQueriesData<{ tasks: Tarefa[] }>({ queryKey: CHAVE }, (old) =>
      old
        ? { ...old, tasks: old.tasks.map((t) => (t.id === id ? { ...t, ...entrada } : t)) }
        : old,
    );
    try {
      return await editar.mutateAsync({ id, entrada });
    } catch (erro) {
      void invalidar();
      throw erro;
    }
  }
}
