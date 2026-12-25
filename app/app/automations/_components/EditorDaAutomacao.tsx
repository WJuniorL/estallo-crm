"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "@/hooks/navegacao/useRouter";

import { Skeleton } from "@/components/ui/skeleton";
import { useAutomationRules } from "@/hooks/webhooks/useAutomationRules";
import { useT } from "@/hooks/i18n/useT";
import { RuleEditor } from "@/app/app/webhooks/_components/RuleEditor";
import { modeloPorId } from "./templates";

/** A tela cheia de criar/editar: migalhas, o editor em modo página e o resumo ao lado. */
export function EditorDaAutomacao({
  ruleId,
  modeloId,
}: {
  ruleId: string | null;
  modeloId: string | null;
}) {
  const t = useT();
  const router = useRouter();
  const { data, isLoading } = useAutomationRules();
  const rule = ruleId ? ((data?.data ?? []).find((r) => r.id === ruleId) ?? null) : null;
  const modelo = modeloId ? (modeloPorId(modeloId)?.modelo ?? null) : null;
  const naoAchou = !!ruleId && !isLoading && !rule;

  return (
    <div className="flex h-full flex-col gap-6">
      <nav
        aria-label={t("Você está em")}
        className="flex items-center gap-2 text-sm text-muted-foreground"
      >
        <Link href="/app/automations" className="underline-offset-4 hover:underline">
          {t("Automações")}
        </Link>
        <span aria-hidden>/</span>
        <span className="font-medium text-text">
          {ruleId ? t("Editar automação") : t("Nova automação")}
        </span>
      </nav>
      <h1 className="es-page-title">
        {ruleId ? (rule?.name ?? t("Editar automação")) : t("Nova automação")}
      </h1>
      {ruleId && isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : naoAchou ? (
        <p className="text-sm text-muted-foreground">
          {t("Esta automação não existe mais.")}{" "}
          <Link href="/app/automations" className="underline">
            {t("Voltar para Automações")}
          </Link>
        </p>
      ) : (
        <RuleEditor
          open
          modo="pagina"
          rule={rule}
          modelo={modelo}
          onOpenChange={(aberto) => {
            if (!aberto) router.push("/app/automations");
          }}
        />
      )}
    </div>
  );
}
