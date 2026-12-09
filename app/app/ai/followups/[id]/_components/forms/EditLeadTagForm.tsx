"use client";

import { useState } from "react";

import { SeletorDeTags } from "@/components/tags/SeletorDeTags";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useT } from "@/hooks/i18n/useT";
import { normalizarTag } from "@/lib/contacts/tag-normalizada";
import { editLeadTagConfigSchema } from "@/lib/followup/graph-schema";

import type { ConfigOf } from "./shared";

/**
 * O nó `edit_lead_tag` (#2065) — as tags que a caixa grava no lead.
 *
 * As tags vêm do mesmo seletor "Buscar ou criar tag" do card do lead, e o
 * config só recebe o que passou no `editLeadTagConfigSchema` — os
 * MESMOS limites da ação `add_tag` (até 10 tags de até 60 caracteres). O merge
 * é idempotente e vem de lá: tag que o lead já tem não duplica, e nada é
 * apagado.
 */
export function EditLeadTagForm({
  config,
  onChange,
}: {
  config: ConfigOf<"edit_lead_tag">;
  onChange: (c: ConfigOf<"edit_lead_tag">) => void;
}) {
  const t = useT();
  const [erro, setErro] = useState<string | null>(null);

  const gravar = (tags: string[]) => {
    const parsed = editLeadTagConfigSchema.safeParse({
      tags,
      ...(config.destino ? { destino: config.destino } : {}),
      ...(config.acao ? { acao: config.acao } : {}),
    });
    if (!parsed.success) {
      setErro(parsed.error.issues[0]?.message ?? t("Configuração inválida."));
      return;
    }
    setErro(null);
    if (parsed.data.tags.join("\u0000") !== config.tags.join("\u0000")) onChange(parsed.data);
  };

  return (
    <div className="space-y-2">
      <Label htmlFor="edit-lead-tag-acao">{t("O que fazer")}</Label>
      <Select
        value={config.acao ?? "add"}
        onValueChange={(v) => onChange({ ...config, acao: v === "remove" ? "remove" : undefined })}
      >
        <SelectTrigger id="edit-lead-tag-acao">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="add">{t("Adicionar tags")}</SelectItem>
          <SelectItem value="remove">{t("Remover tags")}</SelectItem>
        </SelectContent>
      </Select>
      <Label htmlFor="edit-lead-tag-destino">{t("Onde gravar")}</Label>
      <Select
        value={config.destino ?? "card"}
        onValueChange={(v) => {
          const destino = v === "contato" ? "contato" : "card";
          onChange({ ...config, destino: destino === "contato" ? "contato" : undefined });
        }}
      >
        <SelectTrigger id="edit-lead-tag-destino">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="card">{t("No lead")}</SelectItem>
          <SelectItem value="contato">{t("No contato")}</SelectItem>
        </SelectContent>
      </Select>
      <Label>{t("Tags para gravar")}</Label>
      <SeletorDeTags
        entidade={config.destino === "contato" ? "contact" : "lead"}
        valor={config.tags}
        onChange={gravar}
        {...(config.destino === "contato" ? { normalizar: normalizarTag } : {})}
        rotulo={t("Tags para gravar")}
      />
      {erro && <p className="text-xs text-error-fg">{erro}</p>}
      <p className="text-xs text-text-muted">
        {config.acao === "remove"
          ? t("Só as tags listadas saem; as outras ficam.")
          : t("Tags que já existem são mantidas e nada é apagado.")}
      </p>
    </div>
  );
}
