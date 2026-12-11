"use client";

import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";
import { ApiError } from "@/lib/api/types";
import type { Message } from "@/lib/types/messaging";

export interface Proposta {
  id: string;
  acao: "criar_funil";
  dados: { name: string; description: string | null };
  expira_em: string;
  confirmada_em?: string;
}

/** Só a resposta do Otis carrega proposta (`external_id` dele, gravado pelo servidor). */
export function propostaDaMensagem(m: Message): Proposta | null {
  if (!m.external_id?.startsWith("otis-resposta:")) return null;
  const p = m.metadata?.otis_proposta as Proposta | undefined;
  return p?.acao === "criar_funil" && typeof p.dados?.name === "string" ? p : null;
}

/** O que o Otis propôs e o botão que confirma. Nada acontece sem este clique. */
export function PropostaDoOtis({ proposta }: { proposta: Proposta }) {
  const t = useT();
  const [ocupado, setOcupado] = useState(false);
  const [feita, setFeita] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const confirmada = feita || Boolean(proposta.confirmada_em);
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
      <p className="text-xs text-muted-foreground">{t("Criar funil de vendas")}</p>
      <p className="font-semibold wrap-anywhere">{proposta.dados.name}</p>
      {proposta.dados.description && <p className="text-sm wrap-anywhere">{proposta.dados.description}</p>}
      {confirmada ? (
        <p role="status" className="text-sm">
          {t("Funil criado.")}{" "}
          <Link href="/app/kanban" className="font-semibold underline">
            {t("Abrir funis")}
          </Link>
        </p>
      ) : expirada ? (
        <p className="text-sm text-muted-foreground">{t("Proposta expirada. Peça de novo ao Otis.")}</p>
      ) : (
        <Button size="sm" className="mt-1 self-start" disabled={ocupado} onClick={() => void confirmar()}>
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
