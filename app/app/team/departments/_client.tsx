"use client";

import { Carregando } from "@/components/carregamento/Carregando";
import Link from "next/link";
import { useState } from "react";

import { EditorDePermissoes, type ItemDaLista } from "@/components/team/EditorDePermissoes";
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
import { Label } from "@/components/ui/label";
import { channelLabel, useChannelSessions } from "@/hooks/channels/useChannelSessions";
import { useT } from "@/hooks/i18n/useT";
import {
  useDepartamentos,
  useExcluirDepartamento,
  useSalvarDepartamento,
  type Departamento,
} from "@/hooks/team/usePermissoes";
import { usePipelines } from "@/hooks/webhooks/useWebhookSources";
import type { Permissoes } from "@/lib/permissoes/efetiva";

export function useListasDoEditor(): { canais: ItemDaLista[]; funis: ItemDaLista[] } {
  const t = useT();
  const { data: sessoes } = useChannelSessions();
  const { data: pipelines } = usePipelines();
  return {
    canais: (sessoes ?? []).map((s) => ({ id: s.id, rotulo: channelLabel(s, t) })),
    funis: ((pipelines?.data ?? []) as Array<{ id: string; name: string }>).map((p) => ({ id: p.id, rotulo: p.name })),
  };
}

export function DepartamentosClient() {
  const t = useT();
  const { data, isLoading, isError } = useDepartamentos();
  const salvar = useSalvarDepartamento();
  const excluir = useExcluirDepartamento();
  const listas = useListasDoEditor();
  const [editando, setEditando] = useState<{ id?: string; name: string; permissions: Permissoes } | null>(null);
  const [excluindo, setExcluindo] = useState<Departamento | null>(null);

  return (
    <div className="flex flex-col gap-6 p-4 sm:p-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">
            <Link href="/app/team" className="underline-offset-4 hover:underline">{t("Equipe")}</Link> ›
          </p>
          <h1 className="es-page-title">{t("Departamentos")}</h1>
          <p className="text-sm text-muted-foreground">
            {t("Agrupe pessoas e defina o que elas veem. Cada pessoa pode receber ajustes próprios em Equipe.")}
          </p>
        </div>
        <Button className="shrink-0" onClick={() => setEditando({ name: "", permissions: {} })}>
          {t("Novo departamento")}
        </Button>
      </header>

      {isLoading ? <Carregando rotulo={t("Carregando…")} /> : null}
      {isError ? <p className="text-sm text-destructive">{t("Não foi possível carregar os departamentos.")}</p> : null}
      {data && data.length === 0 ? (
        <div className="rounded-md border border-dashed p-6 text-sm text-muted-foreground">
          {t("Nenhum departamento ainda. Sem departamento, cada pessoa continua vendo o que o papel dela permite.")}
        </div>
      ) : null}

      <ul className="grid gap-3 md:grid-cols-2">
        {(data ?? []).map((d) => (
          <li key={d.id} className="flex items-center justify-between gap-3 rounded-md border p-4">
            <div className="min-w-0">
              <p className="truncate font-medium">{d.name}</p>
              <p className="text-sm text-muted-foreground">
                {d.members_count} {d.members_count === 1 ? t("pessoa") : t("pessoas")}
              </p>
            </div>
            <div className="flex shrink-0 gap-2">
              <Button variant="outline" size="sm" onClick={() => setEditando({ id: d.id, name: d.name, permissions: d.permissions })}>
                {t("Editar")}
              </Button>
              <Button variant="ghost" size="sm" className="text-destructive" onClick={() => setExcluindo(d)}>
                {t("Excluir")}
              </Button>
            </div>
          </li>
        ))}
      </ul>

      <Dialog open={!!editando} onOpenChange={(o) => !o && setEditando(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-5xl">
          <DialogHeader>
            <DialogTitle>{editando?.id ? t("Editar departamento") : t("Novo departamento")}</DialogTitle>
            <DialogDescription>
              {t("Mudanças valem na hora para todos do departamento, sem apagar os ajustes individuais.")}
            </DialogDescription>
          </DialogHeader>
          {editando ? (
            <div className="flex flex-col gap-5">
              <div className="flex flex-col gap-2">
                <Label htmlFor="nome-do-departamento">{t("Nome")}</Label>
                <Input
                  id="nome-do-departamento"
                  value={editando.name}
                  maxLength={80}
                  onChange={(e) => setEditando({ ...editando, name: e.target.value })}
                />
              </div>
              <EditorDePermissoes
                modo="departamento"
                valor={editando.permissions}
                onChange={(permissions) => setEditando({ ...editando, permissions })}
                canais={listas.canais}
                funis={listas.funis}
              />
            </div>
          ) : null}
          <DialogFooter className="sticky -bottom-6 z-10 -mx-6 -mb-6 border-t bg-background px-6 py-4">
            <Button variant="ghost" onClick={() => setEditando(null)}>{t("Cancelar")}</Button>
            <Button
              disabled={!editando?.name.trim() || salvar.isPending} carregando={salvar.isPending}
              onClick={() => editando && salvar.mutate(editando, { onSuccess: () => setEditando(null) })}
            >
              {t("Salvar")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!excluindo} onOpenChange={(o) => !o && setExcluindo(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("Excluir departamento")}</DialogTitle>
            <DialogDescription>
              {excluindo && excluindo.members_count > 0
                ? t("Este departamento ainda tem pessoas. Mova cada uma para outro departamento (ou para nenhum) em Equipe antes de excluir.")
                : t("O departamento será excluído. Isso não muda o acesso de ninguém.")}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setExcluindo(null)}>{t("Cancelar")}</Button>
            <Button
              variant="destructive"
              disabled={!excluindo || excluindo.members_count > 0 || excluir.isPending} carregando={excluir.isPending}
              onClick={() => excluindo && excluir.mutate(excluindo.id, { onSuccess: () => setExcluindo(null) })}
            >
              {t("Excluir")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
