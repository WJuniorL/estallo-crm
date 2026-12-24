"use client";

import Link from "next/link";
import { useRouter } from "@/hooks/navegacao/useRouter";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useT } from "@/hooks/i18n/useT";
import { useCriarRoteiro, useRoteiros, type RoteiroNaLista } from "@/hooks/roteiros/useRoteiros";
import { ListChecks, Plus } from "@/lib/ui/icons";

const ROTULO: Record<string, string> = { draft: "Rascunho", active: "Ativo", disabled: "Desativado" };

export function ListaDeRoteiros({ initialData, canWrite }: { initialData: RoteiroNaLista[]; canWrite: boolean }) {
  const t = useT();
  const router = useRouter();
  const { data } = useRoteiros({ initialData });
  const criar = useCriarRoteiro();
  const [aberto, setAberto] = useState(false);
  const [nome, setNome] = useState("");
  const roteiros = data ?? [];

  const novo = (
    <Button onClick={() => setAberto(true)} data-testid="roteiro-novo">
      <Plus aria-hidden /> {t("Novo roteiro")}
    </Button>
  );

  return (
    <div className="flex flex-col gap-4">
      {canWrite && roteiros.length > 0 && <div className="flex justify-end">{novo}</div>}

      {roteiros.length === 0 ? (
        <Card className="flex flex-col items-center gap-3 p-10 text-center" data-testid="roteiros-vazio">
          <ListChecks size={32} aria-hidden className="text-text-muted" />
          <p className="font-medium">{t("Nenhum roteiro de atendimento ainda")}</p>
          <p className="max-w-md text-sm text-text-muted">
            {t(
              "Um roteiro cadastra as perguntas que a IA faz durante a conversa e o que acontece ao concluir — os dados ficam guardados por cliente.",
            )}
          </p>
          {canWrite && novo}
        </Card>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {roteiros.map((r) => (
            <li key={r.id}>
              <Card className="flex h-full flex-col gap-2 p-4">
                <Link
                  href={`/app/ai/atendimento/${r.id}`}
                  className="flex flex-col gap-2"
                  data-testid={`roteiro-${r.id}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-medium">{r.name}</span>
                    <Badge variant={r.status === "active" ? "success" : "neutral"}>{t(ROTULO[r.status] ?? r.status)}</Badge>
                  </div>
                  <span className="text-xs text-text-muted">
                    {r.active_version_id ? t("Versão publicada") : t("Ainda não publicado")}
                  </span>
                </Link>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={aberto} onOpenChange={(v) => (setAberto(v), v || setNome(""))}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("Novo roteiro de atendimento")}</DialogTitle>
            <DialogDescription>
              {t("Nasce como rascunho. Você cadastra as perguntas e o que fazer ao concluir no editor em seguida.")}
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              criar.mutate(nome.trim(), {
                onSuccess: (r) => {
                  setAberto(false);
                  router.push(`/app/ai/atendimento/${r.id}`);
                },
              });
            }}
          >
            <div className="space-y-2">
              <Label htmlFor="roteiro-nome">{t("Nome")}</Label>
              <Input
                id="roteiro-nome"
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder={t("Ex.: Cadastro para financiamento")}
                maxLength={120}
                required
                autoFocus
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAberto(false)} disabled={criar.isPending} carregando={criar.isPending}>
                {t("Cancelar")}
              </Button>
              <Button type="submit" disabled={criar.isPending || nome.trim().length === 0} carregando={criar.isPending}>
                {criar.isPending ? t("Criando…") : t("Criar roteiro")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
