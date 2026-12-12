"use client";

import { Card } from "@/components/ui/card";
import { useT } from "@/hooks/i18n/useT";
import { DIAS_DE_TOLERANCIA_DO_PLANO } from "@/lib/cobranca/acesso-da-assinatura";

export function ReguaDaCobranca() {
  const t = useT();
  return (
    <Card className="max-w-2xl space-y-4 p-6">
      <h2 className="font-semibold">{t("Prazo para renovação")}</h2>
      <ol className="space-y-1 text-sm">
        <li>{t("No vencimento, a empresa recebe um aviso com o caminho para pagar.")}</li>
        <li>{t("Nos últimos dois dias do prazo, a empresa recebe um aviso final.")}</li>
        <li>{t("Após {n} dias corridos, os dados ficam disponíveis para consulta e os canais são desconectados.").replace("{n}", String(DIAS_DE_TOLERANCIA_DO_PLANO))}</li>
        <li>{t("Assim que o pagamento for confirmado, a empresa pode voltar a operar e reconectar os canais.")}</li>
      </ol>
    </Card>
  );
}
