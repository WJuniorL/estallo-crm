"use client";

import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";
import { ApiError } from "@/lib/api/types";
import { PencilSimple } from "@/lib/ui/icons";

/**
 * O nome que a equipe dá a uma conexão ("Comercial", "Suporte"). Opcional:
 * sem nome, a tela mostra o número ou o identificador da conexão.
 *
 * Abre em dois momentos: logo depois de conectar (`aposConectar`, com "Pular")
 * e pelo lápis ao lado do nome.
 */
export function NomearConexao({
  sessionId,
  nomeAtual,
  aposConectar = false,
  aoFechar,
  aoSalvar,
}: {
  sessionId: string;
  nomeAtual: string | null;
  aposConectar?: boolean;
  aoFechar: () => void;
  aoSalvar?: (nome: string | null) => void;
}) {
  const t = useT();
  const [nome, setNome] = useState(nomeAtual ?? "");
  const [salvando, setSalvando] = useState(false);

  async function salvar() {
    setSalvando(true);
    try {
      const res = await apiClient.patch<{ data: { display_name: string | null } }>(
        `/api/v1/channel-sessions/${sessionId}/name`,
        { display_name: nome.trim() || null },
      );
      toast.success(t("Nome da conexão salvo."));
      aoSalvar?.(res.data.display_name);
      aoFechar();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("Não foi possível salvar o nome da conexão."));
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Dialog open onOpenChange={(aberto) => !aberto && aoFechar()}>
      <DialogContent className="sm:max-w-md" data-testid="nomear-conexao">
        <DialogHeader>
          <DialogTitle>{aposConectar ? t("Dê um nome a esta conexão") : t("Nome da conexão")}</DialogTitle>
          <DialogDescription>
            {t("Opcional. O nome aparece no Inbox para a equipe saber por qual número está falando. Sem nome, aparece o número.")}
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void salvar();
          }}
          className="space-y-4"
        >
          <Input
            autoFocus
            value={nome}
            maxLength={80}
            onChange={(e) => setNome(e.target.value)}
            placeholder={t("Ex.: Comercial, Suporte")}
            aria-label={t("Nome da conexão")}
            data-testid="nomear-conexao-campo"
          />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={aoFechar} disabled={salvando} carregando={salvando}>
              {aposConectar ? t("Pular") : t("Cancelar")}
            </Button>
            <Button type="submit" disabled={salvando} carregando={salvando} data-testid="nomear-conexao-salvar">
              {salvando ? t("Salvando…") : t("Salvar")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** O lápis ao lado do nome da conexão. */
export function BotaoRenomearConexao({ onClick, rotulo }: { onClick: () => void; rotulo: string }) {
  const t = useT();
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${t("Editar o nome de")} ${rotulo}`}
      title={t("Editar o nome")}
      data-testid="renomear-conexao"
      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent-soft hover:text-text"
    >
      <PencilSimple size={13} aria-hidden />
    </button>
  );
}

/** O nome salvo da conexão, ou null quando não há (a tela mostra o número). */
export function nomeSalvo(c: { display_name?: string | null } | null | undefined): string | null {
  const nome = c?.display_name;
  return nome ? nome : null;
}
