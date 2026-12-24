"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "@/hooks/navegacao/useRouter";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Combobox } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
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
import { Robot, Plus, Trash, PencilSimple, DownloadSimple, UploadSimple } from "@/lib/ui/icons";
import { exportarAutomacoes, lerAutomacoes } from "@/lib/automation/importar-exportar";
import { SeloDeAutoria } from "@/components/operacao/SeloDeAutoria";
import {
  useAutomationRules,
  useCreateAutomationRule,
  useUpdateAutomationRule,
  useDeleteAutomationRule,
  type AutomationRuleRow,
} from "@/hooks/webhooks/useAutomationRules";
import { TRIGGER_LABELS, type TriggerEvent } from "@/app/app/webhooks/_components/labels";
import { filtrarOrdenado } from "@/lib/busca/busca-tolerante";
import { useT } from "@/hooks/i18n/useT";
import { BIBLIOTECA_DE_MODELOS } from "./templates";

const RULES_QUERY_KEY = ["automation-rules"];

export function MinhasAutomacoes({ onVerTemplates }: { onVerTemplates: () => void }) {
  const t = useT();
  const router = useRouter();
  const { data, isLoading } = useAutomationRules();
  const update = useUpdateAutomationRule();
  const create = useCreateAutomationRule();
  const del = useDeleteAutomationRule();
  const qc = useQueryClient();
  const [deleting, setDeleting] = React.useState<AutomationRuleRow | null>(null);
  const [busca, setBusca] = React.useState("");
  const [situacao, setSituacao] = React.useState("todas");
  const arquivoRef = React.useRef<HTMLInputElement>(null);

  const rules = data?.data ?? [];
  const ativas = rules.filter((r) => r.is_active).length;
  const visiveis = filtrarOrdenado(
    rules
      .filter((r) => situacao === "todas" || (situacao === "ativas" ? r.is_active : !r.is_active))
      .map((r) => ({ value: r.id, label: r.name, sinonimos: t(TRIGGER_LABELS[r.trigger_event as TriggerEvent] ?? r.trigger_event), r })),
    busca,
  ).map((o) => o.r);

  const alternar = (rule: AutomationRuleRow, checked: boolean) => {
    qc.setQueryData<{ data: AutomationRuleRow[] }>(RULES_QUERY_KEY, (old) =>
      old ? { data: old.data.map((r) => (r.id === rule.id ? { ...r, is_active: checked } : r)) } : old,
    );
    update.mutate(
      { id: rule.id, is_active: checked },
      {
        onSuccess: () => toast.success(checked ? t("Automação ligada.") : t("Automação pausada.")),
        onError: () => qc.invalidateQueries({ queryKey: RULES_QUERY_KEY }),
      },
    );
  };

  const duplicar = (rule: AutomationRuleRow) =>
    create.mutate(
      {
        name: `${rule.name} (${t("cópia")})`.slice(0, 120),
        trigger_event: rule.trigger_event,
        conditions: rule.conditions,
        condition_logic: rule.condition_logic ?? "and",
        settings: rule.settings ?? {},
        actions: rule.actions,
        trigger_config: rule.trigger_config ?? {},
      } as never,
      { onSuccess: () => toast.success(t("Automação duplicada — ela nasce pausada.")) },
    );

  const exportar = () => {
    const url = URL.createObjectURL(new Blob([exportarAutomacoes(rules)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "automacoes.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  const importar = async (arquivo: File | undefined) => {
    if (!arquivo) return;
    const { validas, erros } = lerAutomacoes(await arquivo.text());
    let criadas = 0;
    for (const regra of validas) {
      try {
        await create.mutateAsync(regra);
        criadas += 1;
      } catch {
        erros.push(regra.name);
      }
    }
    if (criadas > 0) toast.success(`${criadas} ${criadas === 1 ? t("automação importada") : t("automações importadas")} — ${t("elas nascem pausadas.")}`);
    if (erros.length > 0) toast.error(`${t("Não foi possível importar")}: ${erros.slice(0, 3).join("; ")}`);
  };

  if (isLoading) {
    return (
      <div className="grid gap-3 pt-4 sm:grid-cols-2">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  const destaques = BIBLIOTECA_DE_MODELOS.filter((m) => m.destaque);

  return (
    <div className="space-y-6 pt-4">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder={t("Buscar automação…")}
          aria-label={t("Buscar automação")}
          className="w-full sm:max-w-xs"
        />
        <div className="w-full sm:w-44">
          <Combobox
            aria-label={t("Filtrar por situação")}
            value={situacao}
            onValueChange={setSituacao}
            placeholder={t("Situação")}
            options={[
              { value: "todas", label: t("Todas") },
              { value: "ativas", label: t("Ativas"), sinonimos: "ligadas habilitadas" },
              { value: "pausadas", label: t("Pausadas"), sinonimos: "desligadas inativas" },
            ]}
          />
        </div>
        <p className="text-sm text-muted-foreground sm:ml-auto">
          {rules.length} {rules.length === 1 ? t("automação") : t("automações")} · {ativas} {ativas === 1 ? t("ativa") : t("ativas")}
        </p>
        <input
          ref={arquivoRef}
          type="file"
          accept="application/json,.json"
          className="sr-only"
          aria-label={t("Importar automações")}
          onChange={(e) => {
            void importar(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <Button type="button" variant="outline" className="w-full sm:w-auto" onClick={() => arquivoRef.current?.click()}>
          <UploadSimple /> {t("Importar")}
        </Button>
        <Button type="button" variant="outline" className="w-full sm:w-auto" disabled={rules.length === 0} onClick={exportar}>
          <DownloadSimple /> {t("Exportar")}
        </Button>
        <Button asChild className="w-full sm:w-auto">
          <Link href="/app/automations/new">
            <Plus /> {t("Nova automação")}
          </Link>
        </Button>
      </div>

      {rules.length === 0 ? (
        <Card className="mx-auto max-w-md">
          <CardHeader className="items-center text-center">
            <Robot className="mb-2 h-10 w-10 text-accent-text" />
            <CardTitle>{t("Crie sua primeira automação")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-center">
            <p className="text-sm text-muted-foreground">
              {t("Ex.: quando entrar um contato novo, enviar uma mensagem de boas-vindas.")}
            </p>
          </CardContent>
        </Card>
      ) : visiveis.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("Nenhuma automação encontrada para essa busca.")}</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {visiveis.map((r) => (
            <Card key={r.id}>
              <CardHeader className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="truncate">{r.name}</CardTitle>
                  <Badge variant={r.is_active ? "success" : "neutral"}>{r.is_active ? t("Ativa") : t("Pausada")}</Badge>
                </div>
                <p className="text-xs text-muted-foreground">
                  {t(TRIGGER_LABELS[r.trigger_event as TriggerEvent] ?? r.trigger_event)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {r.actions.length} {r.actions.length === 1 ? t("ação") : t("ações")}
                </p>
                <SeloDeAutoria kind={r.last_change_actor_kind} em={r.last_change_at} />
              </CardHeader>
              <CardContent className="flex items-center justify-between gap-2">
                <Switch
                  checked={r.is_active}
                  disabled={update.isPending}
                  onCheckedChange={(checked) => alternar(r, checked)}
                  aria-label={`${r.is_active ? t("Pausar") : t("Ligar")} ${r.name}`}
                />
                <div className="flex items-center gap-1">
                  <Button type="button" variant="ghost" size="icon" onClick={() => router.push(`/app/automations/${r.id}`)} aria-label={t("Editar automação")}>
                    <PencilSimple />
                  </Button>
                  <Button type="button" variant="ghost" size="sm" disabled={create.isPending} carregando={create.isPending} onClick={() => duplicar(r)}>
                    {t("Duplicar")}
                  </Button>
                  <Button type="button" variant="ghost" size="icon" onClick={() => setDeleting(r)} aria-label={t("Excluir automação")}>
                    <Trash />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-text">{t("Comece por aqui")}</h2>
          <Button type="button" variant="ghost" onClick={onVerTemplates}>
            {t("Ver todos os templates")}
          </Button>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {destaques.map((m) => (
            <Card key={m.id}>
              <CardHeader className="space-y-1">
                <CardTitle className="text-base">{t(m.titulo)}</CardTitle>
                <p className="text-sm text-muted-foreground">{t(m.descricao)}</p>
              </CardHeader>
              <CardContent>
                <Button asChild variant="secondary" size="sm">
                  <Link href={`/app/automations/new?modelo=${m.id}`}>{t("Usar template")}</Link>
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("Excluir esta automação?")}</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting?.name} {t("para de rodar imediatamente. Essa ação não pode ser desfeita.")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("Cancelar")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                if (!deleting) return;
                await del.mutateAsync(deleting.id);
                toast.success(t("Automação excluída."));
                setDeleting(null);
              }}
            >
              {t("Excluir")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
