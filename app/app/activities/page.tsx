import type { Metadata } from "next";
import { PaginaDeConfiguracao } from "@/components/configuracoes/PaginaDeConfiguracao";
import { requireAuth } from "@/lib/auth/server";
import { traduzir } from "@/lib/i18n/dicionario";

import { ActivityReportClient } from "./_components/ActivityReportClient";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Atividades" };

/**
 * Relatório de atividades. A aba "Por etiqueta" saiu com a 0659: ela só existia
 * sobre a etiqueta da CONVERSA, e o Estallo deixou de etiquetar conversas.
 */
export default async function ActivitiesReportPage() {
  const user = await requireAuth();
  // `t` local e não o hook: componente de SERVIDOR — o idioma já vem resolvido
  // pela cadeia pessoa → organização → padrão em `lib/auth/server.ts`.
  const t = (texto: string) => traduzir(texto, user.idioma);

  return (
    <PaginaDeConfiguracao
      titulo={t("Atividades")}
      descricao={t("O que aconteceu na operação no período — e quanto disso foi a equipe.")}
      larga
    >
      <ActivityReportClient />
    </PaginaDeConfiguracao>
  );
}
