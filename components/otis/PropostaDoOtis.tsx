"use client";

import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";
import { ApiError } from "@/lib/api/types";
import type { PropostaDoOtis as PropostaGravada } from "@/lib/otis/propostas";
import type { Message } from "@/lib/types/messaging";

export type Proposta = PropostaGravada & {
  id: string;
  expira_em: string;
  confirmada_em?: string;
};

const textoDaProposta = {
  criar_funil: { titulo: "Criar funil de vendas", confirmacao: "Funil criado.", href: "/app/kanban", link: "Abrir funis" },
  criar_agente: { titulo: "Criar rascunho de agente de IA", confirmacao: "Rascunho de agente criado.", href: "/app/ai/agents", link: "Abrir agentes" },
  criar_automacao: { titulo: "Criar automação desativada", confirmacao: "Automação criada e desativada.", href: "/app/automations", link: "Abrir automações" },
  editar_automacao: { titulo: "Alterar automação", confirmacao: "Automação alterada e desligada. Confira e ligue de novo.", href: "/app/automations", link: "Abrir automações" },
} satisfies Record<PropostaGravada["acao"], { titulo: string; confirmacao: string; href: string; link: string }>;

/** Só a resposta do Otis carrega proposta (`external_id` dele, gravado pelo servidor). */
export function propostaDaMensagem(m: Message): Proposta | null {
  if (!m.external_id?.startsWith("otis-resposta:")) return null;
  const p = m.metadata?.otis_proposta as Proposta | undefined;
  return p && Object.hasOwn(textoDaProposta, p.acao) && typeof p.dados?.name === "string" ? p : null;
}

/** O que o Otis propôs e o botão que confirma. Nada acontece sem este clique. */
export function PropostaDoOtis({ proposta }: { proposta: Proposta }) {
  const t = useT();
  const [ocupado, setOcupado] = useState(false);
  const [feita, setFeita] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const confirmada = feita || Boolean(proposta.confirmada_em);
  const texto = textoDaProposta[proposta.acao];
  const descricao = "description" in proposta.dados ? proposta.dados.description : undefined;
  // Medido ao montar; um clique depois do prazo o servidor recusa com a mesma frase.
  const [expirada] = useState(() => Date.parse(proposta.expira_em) <= Date.now());

  async function confirmar() {
    setOcupado(true);
    setErro(null);
    try {
      await apiClient.post(`/api/v1/otis/propostas/${proposta.id}/confirmar`, {});
      setFeita(true);
    } catch (e) {
      setErro(e instanceof ApiError && e.message ? e.message : t("Não consegui confirmar agora. Tente de novo."));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className="mt-2 flex flex-col gap-1 rounded-md border border-border bg-background p-3 text-foreground">
      <p className="text-xs text-muted-foreground">{t(texto.titulo)}</p>
      <p className="font-semibold wrap-anywhere">{proposta.dados.name}</p>
      {descricao && <p className="text-sm wrap-anywhere">{descricao}</p>}
      {confirmada ? (
        <p role="status" className="text-sm">
          {t(texto.confirmacao)}{" "}
          <Link href={texto.href} className="font-semibold underline">
            {t(texto.link)}
          </Link>
        </p>
      ) : expirada ? (
        <p className="text-sm text-muted-foreground">{t("Proposta expirada. Peça de novo ao Otis.")}</p>
      ) : (
        <Button size="sm" className="mt-1 self-start" disabled={ocupado} carregando={ocupado} onClick={() => void confirmar()}>
          {t("Confirmar")}
        </Button>
      )}
      {erro && (
        <p role="alert" className="text-sm text-destructive">
          {erro}
        </p>
      )}
    </div>
  );
}
