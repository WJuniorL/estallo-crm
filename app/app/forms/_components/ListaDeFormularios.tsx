"use client";

import Link from "next/link";
import { useState } from "react";

import { FormularioPublico } from "@/components/forms/FormularioPublico";
import { PaginaDeConfiguracao } from "@/components/configuracoes/PaginaDeConfiguracao";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { useDeleteForm, useForms } from "@/hooks/forms/useForms";
import { useT } from "@/hooks/i18n/useT";
import { useAutomationRules } from "@/hooks/webhooks/useAutomationRules";
import { paraPublico, type Formulario } from "@/lib/forms/definicao";
import { ClipboardText, PencilSimple, Plus, ShareNetwork, Trash, Tray } from "@/lib/ui/icons";

import { CompartilharFormulario } from "./CompartilharFormulario";

type Filtro = "todos" | "ativos" | "inativos";

export function ListaDeFormularios() {
  const t = useT();
  const { data: formularios, isLoading, isError, refetch } = useForms();
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [compartilhando, setCompartilhando] = useState<Formulario | null>(null);
  const [apagando, setApagando] = useState<Formulario | null>(null);

  const todos = formularios ?? [];
  const ativos = todos.filter((f) => f.is_active);
  const visiveis = filtro === "todos" ? todos : todos.filter((f) => f.is_active === (filtro === "ativos"));

  return (
    <PaginaDeConfiguracao
      titulo={t("Formulários")}
      descricao={t("Monte um formulário, publique por link ou no seu site e receba cada resposta como contato e lead.")}
      acao={
        todos.length > 0 && (
          <Button asChild className="w-full sm:w-auto">
            <Link href="/app/forms/new">
              <Plus /> {t("Novo formulário")}
            </Link>
          </Button>
        )
      }
    >
      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((n) => (
            <Skeleton key={n} className="h-72 w-full rounded-[14px]" />
          ))}
        </div>
      ) : isError ? (
        <div className="space-y-3 rounded-[14px] border bg-card p-8 text-center">
          <p className="text-sm">{t("Não foi possível carregar os formulários.")}</p>
          <Button variant="secondary" onClick={() => void refetch()}>
            {t("Tentar de novo")}
          </Button>
        </div>
      ) : todos.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-[14px] border bg-card px-6 py-12 text-center">
          <ClipboardText size={36} className="text-accent-text" aria-hidden />
          <h2 className="font-display text-base font-semibold">{t("Crie seu primeiro formulário")}</h2>
          <p className="max-w-[52ch] text-sm text-muted-foreground">
            {t("Escolha as perguntas, deixe com a cara da sua marca e compartilhe o link. Não precisa de site.")}
          </p>
          <Button asChild>
            <Link href="/app/forms/new">
              <Plus /> {t("Novo formulário")}
            </Link>
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          <SegmentedControl<Filtro>
            ariaLabel={t("Filtrar formulários")}
            value={filtro}
            onValueChange={setFiltro}
            options={[
              { value: "todos", label: `${t("Todos")} (${todos.length})` },
              { value: "ativos", label: `${t("Ativos")} (${ativos.length})` },
              { value: "inativos", label: `${t("Inativos")} (${todos.length - ativos.length})` },
            ]}
          />
          {visiveis.length === 0 ? (
            <p className="rounded-[14px] border bg-card p-8 text-center text-sm text-muted-foreground">
              {filtro === "ativos" ? t("Nenhum formulário ativo.") : t("Nenhum formulário inativo.")}
            </p>
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {visiveis.map((f) => (
                <Cartao
                  key={f.id}
                  form={f}
                  aoCompartilhar={() => setCompartilhando(f)}
                  aoApagar={() => setApagando(f)}
                />
              ))}
            </ul>
          )}
        </div>
      )}

      <CompartilharFormulario form={compartilhando} onOpenChange={(o) => !o && setCompartilhando(null)} />
      <ConfirmarExclusao form={apagando} onOpenChange={(o) => !o && setApagando(null)} />
    </PaginaDeConfiguracao>
  );
}

function Cartao({
  form,
  aoCompartilhar,
  aoApagar,
}: {
  form: Formulario;
  aoCompartilhar: () => void;
  aoApagar: () => void;
}) {
  const t = useT();
  const editar = `/app/forms/${form.id}`;
  return (
    <li className="flex flex-col overflow-hidden rounded-[14px] border bg-card" data-testid="cartao-de-formulario">
      <Link href={editar} tabIndex={-1} aria-hidden className="block h-40 overflow-hidden border-b bg-surface-elevated">
        {/* A miniatura é o próprio formulário, reduzido. `inert`: nada nela recebe foco nem clique. */}
        <div inert className="pointer-events-none origin-top px-6 pt-4 [zoom:0.42]">
          <FormularioPublico dados={paraPublico(form, form.logo_url)} />
        </div>
      </Link>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-2">
          <Link href={editar} className="min-w-0 font-semibold break-words hover:underline">
            {form.name}
          </Link>
          <Badge variant={form.is_active ? "success" : "neutral"}>{form.is_active ? t("Ativo") : t("Inativo")}</Badge>
        </div>
        <p className="text-[13px] text-muted-foreground tabular-nums">
          {form.fields.length} {form.fields.length === 1 ? t("campo") : t("campos")} • {form.envios}{" "}
          {form.envios === 1 ? t("envio") : t("envios")}
        </p>
        <div className="mt-auto flex items-center gap-1">
          <Button asChild variant="secondary" size="sm" className="mr-auto">
            <Link href={`${editar}?aba=envios`}>
              <Tray /> {t("Envios")}
            </Link>
          </Button>
          <Button variant="ghost" size="icon" aria-label={`${t("Compartilhar")} ${form.name}`} title={t("Compartilhar")} onClick={aoCompartilhar}>
            <ShareNetwork />
          </Button>
          <Button asChild variant="ghost" size="icon">
            <Link href={editar} aria-label={`${t("Editar")} ${form.name}`} title={t("Editar")}>
              <PencilSimple />
            </Link>
          </Button>
          <Button variant="ghost" size="icon" aria-label={`${t("Apagar")} ${form.name}`} title={t("Apagar")} onClick={aoApagar}>
            <Trash />
          </Button>
        </div>
      </div>
    </li>
  );
}

function ConfirmarExclusao({ form, onOpenChange }: { form: Formulario | null; onOpenChange: (aberto: boolean) => void }) {
  const t = useT();
  const apagar = useDeleteForm();
  const { data: regras } = useAutomationRules();
  const afetadas = (regras?.data ?? []).filter(
    (r) => r.trigger_event === "form.submitted" && r.trigger_config?.form_id === form?.id,
  );
  return (
    <AlertDialog open={!!form} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t("Apagar o formulário")} “{form?.name}”?
          </AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-3">
              <p>
                {t("O link e o formulário no seu site param de funcionar na hora. Os contatos e leads que já entraram continuam no CRM.")}
              </p>
              {afetadas.length > 0 && (
                <div>
                  <p className="font-semibold text-text">{t("Estas automações vão parar de disparar:")}</p>
                  <ul className="mt-1 list-disc pl-5">
                    {afetadas.map((r) => (
                      <li key={r.id}>{r.name}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("Cancelar")}</AlertDialogCancel>
          <AlertDialogAction
            className={buttonVariants({ variant: "destructive" })}
            disabled={apagar.isPending}
            carregando={apagar.isPending}
            onClick={(e) => {
              e.preventDefault();
              if (form) apagar.mutate(form.id, { onSuccess: () => onOpenChange(false) });
            }}
          >
            {apagar.isPending ? t("Apagando…") : t("Apagar formulário")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
