"use client";

import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { FormularioDeTarefa } from "@/app/app/tasks/_components/FormularioDeTarefa";
import { Button } from "@/components/ui/button";
import { BlocoRecolhivel } from "@/components/ui/bloco-recolhivel";
import { Skeleton } from "@/components/ui/skeleton";
import { useTagDeIdioma } from "@/hooks/i18n/useLocaleDeData";
import { useT } from "@/hooks/i18n/useT";
import { useAssignableMembers } from "@/hooks/inbox/useAssignableMembers";
import { useTasks } from "@/hooks/tasks/useTasks";
import { estaAtrasada, estaEncerrada, type NovaTarefa, type Tarefa } from "@/lib/tarefas/tipos";
import { Check, Kanban, ListChecks, PencilSimple, Trash, UserCircle } from "@/lib/ui/icons";
import { cn } from "@/lib/utils";

interface Props {
  contactId: string;
  /** Quem está no painel: vira "Eu" na linha e o responsável padrão no formulário. */
  usuarioId: string | undefined;
  /** agent+ e fora do suporte só-leitura: a mesma régua das rotas de tarefa. */
  podeEditar: boolean;
  /** Abre o card do negócio ali mesmo no Inbox; `false` quando o painel não o conhece. */
  onAbrirLead: (leadId: string) => boolean;
}

/**
 * "Tarefas pendentes" no painel do Inbox: o que ainda pede ação em TODOS os
 * negócios deste contato (e as tarefas presas direto ao contato).
 *
 * A lista filtra `estaEncerrada` no cliente de propósito: `alternarConcluida`
 * é otimista, então a tarefa concluída some na hora, sem esperar a releitura.
 */
export function TarefasPendentesDoContato({ contactId, usuarioId, podeEditar, onAbrirLead }: Props) {
  const t = useT();
  const { tarefas, carregando, falhou, recarregar, editarTarefa, apagarTarefa, alternarConcluida } =
    useTasks({ do_contato: contactId, aberto: true });
  const membros = useAssignableMembers(podeEditar);
  const nomes = new Map(
    (Array.isArray(membros.data) ? membros.data : []).map((m) => [m.user_id, m.full_name]),
  );
  const [emEdicao, setEmEdicao] = useState<Tarefa | null>(null);
  const [aberturas, setAberturas] = useState(0);

  const pendentes = tarefas.filter((tarefa) => !estaEncerrada(tarefa));

  function nomeDoResponsavel(tarefa: Tarefa): string | null {
    if (!tarefa.assigned_to) return null;
    if (tarefa.assigned_to === usuarioId) return t("Eu");
    return nomes.get(tarefa.assigned_to) ?? null;
  }

  async function salvar(entrada: NovaTarefa) {
    if (!emEdicao) return;
    editarTarefa(emEdicao.id, entrada).catch((erro: unknown) =>
      toast.error(t("Não foi possível salvar a tarefa."), {
        description: erro instanceof Error ? erro.message : undefined,
      }),
    );
  }

  return (
    <BlocoRecolhivel
      id="inbox-tarefas"
      data-testid="inbox-tarefas"
      titulo={t("Tarefas pendentes")}
      icone={<ListChecks size={14} aria-hidden />}
      contagem={carregando || falhou ? null : pendentes.length}
    >
      {falhou ? (
        <div className="space-y-1">
          <p className="text-xs text-error-fg">{t("Não consegui ler estes dados.")}</p>
          <Button size="sm" variant="outline" onClick={() => void recarregar()}>
            {t("Tentar de novo")}
          </Button>
        </div>
      ) : carregando ? (
        <Skeleton className="h-14 w-full" />
      ) : pendentes.length === 0 ? (
        <p className="text-xs text-muted-foreground">{t("Nenhuma tarefa pendente.")}</p>
      ) : (
        <ul className="space-y-1.5">
          {pendentes.map((tarefa) => (
            <LinhaDaTarefa
              key={tarefa.id}
              tarefa={tarefa}
              podeEditar={podeEditar}
              responsavel={nomeDoResponsavel(tarefa)}
              onAbrirLead={onAbrirLead}
              aoConcluir={() =>
                alternarConcluida(tarefa).catch(() =>
                  toast.error(t("Não foi possível salvar a tarefa.")),
                )
              }
              aoEditar={() => {
                setEmEdicao(tarefa);
                setAberturas((n) => n + 1);
              }}
              aoApagar={() =>
                apagarTarefa(tarefa.id).catch(() =>
                  toast.error(t("Não foi possível apagar a tarefa.")),
                )
              }
            />
          ))}
        </ul>
      )}
      {emEdicao && (
        <FormularioDeTarefa
          key={aberturas}
          aberto
          aoMudarAbertura={(aberto) => {
            if (!aberto) setEmEdicao(null);
          }}
          tarefa={emEdicao}
          aoSalvar={salvar}
          leadId={emEdicao.lead_id}
          contactId={emEdicao.contact_id ?? contactId}
          responsavelPadrao={usuarioId ?? null}
          tituloDoNegocio={emEdicao.lead?.title}
        />
      )}
    </BlocoRecolhivel>
  );
}

function LinhaDaTarefa({
  tarefa,
  podeEditar,
  responsavel,
  aoConcluir,
  aoEditar,
  aoApagar,
  onAbrirLead,
}: {
  tarefa: Tarefa;
  podeEditar: boolean;
  responsavel: string | null;
  onAbrirLead: (leadId: string) => boolean;
  aoConcluir: () => Promise<unknown>;
  aoEditar: () => void;
  aoApagar: () => Promise<unknown>;
}) {
  const t = useT();
  const tag = useTagDeIdioma();
  const [confirmando, setConfirmando] = useState(false);
  const atrasada = estaAtrasada(tarefa);

  return (
    <li
      data-testid={`inbox-tarefa-${tarefa.id}`}
      className={cn(
        "flex items-start gap-2 rounded-md border p-2 text-xs",
        atrasada ? "border-warning-border bg-warning-bg/40" : "border-border",
      )}
    >
      {podeEditar && (
        <button
          type="button"
          role="checkbox"
          aria-checked={false}
          aria-label={t("Marcar como concluída")}
          title={t("Marcar como concluída")}
          data-testid={`inbox-tarefa-concluir-${tarefa.id}`}
          onClick={() => void aoConcluir()}
          className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-md border border-muted-foreground/40 text-transparent transition-colors hover:border-primary hover:text-accent-text"
        >
          <Check size={11} weight="bold" aria-hidden />
        </button>
      )}
      <div className="min-w-0 flex-1">
        <p className="font-medium wrap-anywhere text-text">{tarefa.title}</p>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
          <span className={cn(atrasada && "font-semibold text-destructive")}>
            {tarefa.due_date
              ? new Date(tarefa.due_date).toLocaleString(tag, {
                  day: "2-digit",
                  month: "2-digit",
                  hour: "2-digit",
                  minute: "2-digit",
                })
              : t("Sem prazo")}
          </span>
          {responsavel && (
            <span className="flex items-center gap-1">
              <UserCircle size={11} aria-hidden />
              {responsavel}
            </span>
          )}
        </div>
        {tarefa.lead && (
          <Link
            href={`/app/leads/${tarefa.lead.id}`}
            // O card do negócio abre aqui mesmo; o link fica para o negócio que o
            // painel não lista (e para abrir em outra aba).
            onClick={(e) => {
              if (!e.metaKey && !e.ctrlKey && tarefa.lead && onAbrirLead(tarefa.lead.id)) e.preventDefault();
            }}
            className="mt-0.5 flex min-w-0 items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground hover:underline"
            title={tarefa.lead.title}
            data-testid={`inbox-tarefa-lead-${tarefa.id}`}
          >
            <Kanban size={11} aria-hidden className="shrink-0" />
            <span className="truncate">{tarefa.lead.title}</span>
          </Link>
        )}
      </div>
      {podeEditar && (
        <div className="flex shrink-0 items-center gap-0.5">
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6"
            aria-label={t("Editar a tarefa")}
            title={t("Editar a tarefa")}
            onClick={aoEditar}
          >
            <PencilSimple size={13} aria-hidden />
          </Button>
          {confirmando ? (
            <Button
              variant="destructive"
              size="sm"
              className="h-6 px-1.5 text-[11px]"
              onClick={() => void aoApagar()}
            >
              {t("Confirmar")}
            </Button>
          ) : (
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6"
              aria-label={t("Apagar a tarefa")}
              title={t("Apagar a tarefa")}
              onClick={() => setConfirmando(true)}
              onBlur={() => setConfirmando(false)}
            >
              <Trash size={13} aria-hidden />
            </Button>
          )}
        </div>
      )}
    </li>
  );
}
