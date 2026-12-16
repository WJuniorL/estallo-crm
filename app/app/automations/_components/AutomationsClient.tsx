"use client";
import * as React from "react";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { ActivityTab } from "@/app/app/webhooks/_components/ActivityTab";
import { useT } from "@/hooks/i18n/useT";
import { ExecutionRetentionButton } from "@/app/app/ai/followups/_components/ExecutionRetentionButton";
import { MinhasAutomacoes } from "./MinhasAutomacoes";
import { RetornosAgendados } from "./RetornosAgendados";
import { TemplatesTab } from "./TemplatesTab";

export function AutomationsClient() {
  const t = useT();
  // Radix Tabs gera ids via useId; com SSR streamado os ids divergem entre
  // server e client. Mesmo padrão do resto do app: skeleton no SSR, Tabs após o mount.
  const mounted = React.useSyncExternalStore(
    React.useCallback(() => () => {}, []),
    () => true,
    () => false,
  );
  const [aba, setAba] = React.useState("minhas");

  if (!mounted) {
    return (
      <div className="flex-1">
        <Skeleton className="h-9 w-[420px] max-w-full" />
      </div>
    );
  }

  return (
    <Tabs value={aba} onValueChange={setAba} className="flex-1">
      <TabsList>
        <TabsTrigger value="minhas">{t("Minhas automações")}</TabsTrigger>
        <TabsTrigger value="templates">{t("Templates")}</TabsTrigger>
        <TabsTrigger value="historico">{t("Histórico de execuções")}</TabsTrigger>
      </TabsList>
      <TabsContent value="minhas">
        <MinhasAutomacoes onVerTemplates={() => setAba("templates")} />
      </TabsContent>
      <TabsContent value="templates">
        <TemplatesTab />
      </TabsContent>
      <TabsContent value="historico">
        <div className="flex justify-end pt-4">
          <ExecutionRetentionButton endpoint="/api/v1/automation-rules/retention" />
        </div>
        <RetornosAgendados />
        <ActivityTab />
      </TabsContent>
    </Tabs>
  );
}
