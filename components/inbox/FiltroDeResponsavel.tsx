"use client";

import { Combobox } from "@/components/ui/combobox";
import { useT } from "@/hooks/i18n/useT";
import { useAssignableMembers } from "@/hooks/inbox/useAssignableMembers";

/**
 * "Responsável" do filtro da Inbox — só para gerente e acima (a rota recusa o resto).
 * Os membros vêm da MESMA fonte da transferência de conversa (`useAssignableMembers`).
 * Mora num componente à parte para o hook só rodar onde o campo aparece.
 */
export function CampoResponsavel({
  value,
  onChange,
}: {
  value: string | undefined;
  onChange: (id: string | undefined) => void;
}) {
  const t = useT();
  const { data: membros } = useAssignableMembers(true);
  return (
    <div className="ibx-filter-field">
      <label htmlFor="ibx-filtro-responsavel">{t("Responsável")}</label>
      <Combobox
        id="ibx-filtro-responsavel"
        aria-label={t("Filtrar por responsável")}
        value={value ?? "all"}
        onValueChange={(v) => onChange(v === "all" ? undefined : v)}
        placeholder={t("Todos os responsáveis")}
        options={[
          { value: "all", label: t("Todos os responsáveis") },
          ...(membros ?? []).map((m) => ({ value: m.user_id, label: m.full_name || t("Sem nome") })),
        ]}
      />
    </div>
  );
}

/** O nome de quem o filtro escolheu, para o chip dos filtros ativos. */
export function useNomeDoResponsavel(id: string | undefined): string {
  const t = useT();
  const { data: membros } = useAssignableMembers(!!id);
  return membros?.find((m) => m.user_id === id)?.full_name || t("Responsável");
}
