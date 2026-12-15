"use client";

import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useSessoesDePresenca } from "@/hooks/atendimento/usePresenca";
import { useT } from "@/hooks/i18n/useT";
import { useTagDeIdioma } from "@/hooks/i18n/useLocaleDeData";

/** "2 h 05 min" / "12 min" / "menos de 1 min". */
function duracao(segundos: number, t: (texto: string) => string): string {
  const min = Math.floor(segundos / 60);
  if (min < 1) return t("menos de 1 min");
  const h = Math.floor(min / 60);
  return h > 0 ? `${h} h ${String(min % 60).padStart(2, "0")} min` : `${min} min`;
}

const MOTIVO_DO_FIM: Record<string, string> = {
  manual: "Mudou para offline",
  logout: "Saiu do CRM",
  expirou: "Fechou o navegador",
  gestor: "Alterado pelo gestor",
  plantao: "Plantão desligado",
  removido: "Removido da equipe",
};

/**
 * Histórico de presença: cada linha é um período online (de ficar online até
 * ficar offline), com o tempo ausente dentro dele. Lê `presence_sessions`,
 * escrita só pelo gatilho da 0722.
 */
export function HistoricoDePresenca({
  userId,
  nome,
  onClose,
}: {
  userId: string;
  nome: string;
  onClose: () => void;
}) {
  const t = useT();
  const tagDoIdioma = useTagDeIdioma();
  const sessoes = useSessoesDePresenca(userId);
  // Fim da sessão em andamento = a hora em que o diálogo abriu.
  const [abertoEm] = useState(() => Date.now());
  const quando = (iso: string) =>
    new Date(iso).toLocaleString(tagDoIdioma, {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {t("Histórico de presença de")} {nome}
          </DialogTitle>
          <DialogDescription>
            {t("Cada linha é um período online, do momento em que ficou online até ficar offline.")}
          </DialogDescription>
        </DialogHeader>
        {sessoes.isLoading ? (
          <Skeleton className="h-24 w-full" />
        ) : sessoes.isError ? (
          <p className="text-sm text-destructive">{t("Não foi possível carregar o histórico.")}</p>
        ) : (sessoes.data ?? []).length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("Nenhum período online registrado ainda.")}</p>
        ) : (
          <div className="max-h-[60vh] overflow-auto" data-testid="historico-de-presenca">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("Entrou")}</TableHead>
                  <TableHead>{t("Saiu")}</TableHead>
                  <TableHead>{t("Online")}</TableHead>
                  <TableHead>{t("Ausente")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(sessoes.data ?? []).map((s) => {
                  const fim = s.ended_at ? new Date(s.ended_at).getTime() : abertoEm;
                  const total = Math.max(0, (fim - new Date(s.started_at).getTime()) / 1000);
                  return (
                    <TableRow key={s.id}>
                      <TableCell className="whitespace-nowrap">{quando(s.started_at)}</TableCell>
                      <TableCell className="whitespace-nowrap">
                        {s.ended_at ? (
                          <span title={t(MOTIVO_DO_FIM[s.ended_reason ?? ""] ?? "")}>{quando(s.ended_at)}</span>
                        ) : (
                          <Badge variant="success">{t("Em andamento")}</Badge>
                        )}
                      </TableCell>
                      <TableCell>{duracao(Math.max(0, total - s.away_seconds), t)}</TableCell>
                      <TableCell>{duracao(s.away_seconds, t)}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("Fechar")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
