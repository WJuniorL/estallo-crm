"use client";
import * as React from "react";
import { useMutation, useQuery } from "@tanstack/react-query";

import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/lib/api/client";
import { showApiError } from "@/components/feedback/ApiErrorToast";
import type { Simulacao } from "@/lib/automation/simular";
import { ACTION_LABELS, type ActionType } from "@/app/app/webhooks/_components/labels";
import { useT } from "@/hooks/i18n/useT";

interface Props {
  /** O que a regra é HOJE na tela (não o que está salvo): a gente testa o que se vê. */
  regra: () => Record<string, unknown>;
}

const TEXTO_DO_RESULTADO: Record<string, string> = {
  rodaria: "Rodaria agora",
  dispensada: "Seria dispensada (o «Só se» não vale para este caso)",
  depende: "Depende do que o cliente responder",
  espera: "A automação espera aqui",
  fim: "A automação termina aqui",
};

function textoDaEspera(e: NonNullable<Simulacao["passos"][number]["espera"]>, t: (s: string) => string): string {
  if (e.ate_as) return `${t("até as")} ${e.ate_as}`;
  const m = e.minutos ?? 0;
  const prazo = m % 1440 === 0 ? `${m / 1440} ${t("dia(s)")}` : m % 60 === 0 ? `${m / 60} ${t("hora(s)")}` : `${m} ${t("min")}`;
  return e.resposta ? `${t("até a resposta, por no máximo")} ${prazo}` : prazo;
}

/** "Testar": escolhe um negócio real e mostra o que a automação faria — nada é enviado nem gravado. */
export function TestarAutomacao({ regra }: Props) {
  const t = useT();
  const [busca, setBusca] = React.useState("");
  const [leadId, setLeadId] = React.useState("");

  const { data: leads } = useQuery({
    queryKey: ["automation-test-leads", busca],
    queryFn: async () =>
      apiClient.get<{ data: Array<{ id: string; title: string }> }>(
        `/api/v1/leads?limit=10${busca.trim() ? `&search=${encodeURIComponent(busca.trim())}` : ""}`,
      ),
    staleTime: 10_000,
  });
  const teste = useMutation({
    mutationFn: async () => apiClient.post<{ data: Simulacao }>("/api/v1/automation-rules/test", { ...regra(), lead_id: leadId }),
    onError: showApiError,
  });
  const resultado = teste.data?.data;

  return (
    <section aria-label={t("Testar a automação")} className="space-y-3 rounded-md border border-border bg-card p-4 text-sm">
      <h3 className="text-base font-semibold text-text">{t("Testar")}</h3>
      <p className="text-muted-foreground">
        {t("Escolha um lead e veja o que esta automação faria com ele. Nada é enviado nem gravado.")}
      </p>
      <Input
        value={busca}
        onChange={(e) => setBusca(e.target.value)}
        placeholder={t("Buscar lead pelo nome…")}
        aria-label={t("Buscar lead")}
      />
      <Combobox
        aria-label={t("Lead para testar")}
        value={leadId}
        onValueChange={setLeadId}
        placeholder={t("Escolha o lead")}
        searchPlaceholder={t("Filtrar…")}
        emptyText={t("Nenhum lead encontrado.")}
        options={(leads?.data ?? []).map((l) => ({ value: l.id, label: l.title }))}
      />
      <Button type="button" variant="secondary" disabled={!leadId || teste.isPending} carregando={teste.isPending} onClick={() => teste.mutate()}>
        {teste.isPending ? t("Testando…") : t("Testar com este lead")}
      </Button>
      {resultado ? (
        resultado.casa ? (
          <ol className="list-decimal space-y-1 pl-5">
            {resultado.passos.map((p) => (
              <li key={p.posicao}>
                <span className="font-medium text-text">{t(ACTION_LABELS[p.type as ActionType] ?? p.type)}</span>
                <span className="block text-xs text-muted-foreground">
                  {t(TEXTO_DO_RESULTADO[p.resultado] ?? p.resultado)}
                  {p.espera ? ` — ${textoDaEspera(p.espera, t)}` : ""}
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-muted-foreground">{t("As condições não valem para este lead: a automação nem começaria.")}</p>
        )
      ) : null}
    </section>
  );
}
