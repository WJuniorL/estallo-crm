"use client";

import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { useT } from "@/hooks/i18n/useT";
import { HEADER_ORG_DA_ABA, orgDaAba } from "@/lib/auth/org-da-aba";
import { DownloadSimple } from "@/lib/ui/icons";

/**
 * EXPORTAR LEADS — o CSV do funil aberto, com o mesmo botão e o mesmo gesto do
 * "Exportar" de Contatos. Com filtro na tela, sai o que a pessoa está vendo
 * (`ids`); sem filtro, o funil inteiro. A planilha tem os cabeçalhos do
 * importador: ajustar e voltar pelo "Importar" funciona.
 */
/** O gesto de exportar sem o botão: o cabeçalho do funil o usa no menu "⋯", o botão abaixo, onde há espaço. */
export function useExportarLeads(pipelineId: string, ids?: string[]) {
  const t = useT();
  const [exportando, setExportando] = useState(false);

  async function exportar() {
    setExportando(true);
    try {
      const aba = orgDaAba();
      const res = await fetch("/api/v1/leads/export", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", ...(aba?.orgId ? { [HEADER_ORG_DA_ABA]: aba.orgId } : {}) },
        body: JSON.stringify({ pipeline_id: pipelineId, ...(ids ? { ids } : {}) }),
      });
      if (!res.ok) {
        toast.error(t("Não foi possível exportar os leads."));
        return;
      }
      const blob = await res.blob();
      const nome = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? "leads.csv";
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = nome;
      a.click();
      URL.revokeObjectURL(url);
      const truncado = res.headers.get("X-Export-Truncado");
      if (truncado) toast.info(`${t("Exportados os primeiros")} ${truncado} ${t("leads")}.`);
    } catch {
      toast.error(t("Não foi possível exportar os leads."));
    } finally {
      setExportando(false);
    }
  }

  return { exportando, exportar };
}

export function ExportarLeads({ pipelineId, ids }: { pipelineId: string; ids?: string[] }) {
  const t = useT();
  const { exportando, exportar } = useExportarLeads(pipelineId, ids);
  return (
    <Button
      variant="outline"
      disabled={exportando}
      title={t("Exporta em CSV os leads deste funil que estão na tela")}
      data-testid="funil-exportar"
      onClick={() => void exportar()}
    >
      <DownloadSimple size={16} weight="bold" aria-hidden />
      <span>{exportando ? t("Exportando…") : t("Exportar")}</span>
    </Button>
  );
}
