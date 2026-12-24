"use client";
import { Button } from "@/components/ui/button";
import { useCancelarRetorno, useRetornosAgendados } from "@/hooks/automations/useRetornosAgendados";
import { useT } from "@/hooks/i18n/useT";

/** Retornos que a IA marcou ("te chamo dia 30"): ficam à vista e a equipe pode desmarcar. */
export function RetornosAgendados() {
  const t = useT();
  const { data, isLoading } = useRetornosAgendados();
  const cancelar = useCancelarRetorno();

  if (isLoading || !data || data.length === 0) return null;

  return (
    <section className="mt-4 rounded-lg border border-border bg-surface p-4" aria-label={t("Retornos agendados pela IA")}>
      <h3 className="text-sm font-medium text-text">{t("Retornos agendados pela IA")}</h3>
      <p className="mt-1 text-xs text-text-muted">
        {t("A IA prometeu voltar a falar com estes contatos. Cancele se a promessa não vale mais.")}
      </p>
      <ul className="mt-3 divide-y divide-border">
        {data.map((r) => (
          <li key={r.id} className="flex items-center justify-between gap-3 py-2 text-sm">
            <div className="min-w-0">
              <p className="truncate font-medium text-text">{r.contact_name}</p>
              <p className="truncate text-xs text-text-muted">
                {new Date(r.next_run_at).toLocaleString()}
                {r.reason ? ` · ${r.reason}` : ""}
              </p>
            </div>
            <Button
              size="sm"
              variant="outline"
              disabled={cancelar.isPending} carregando={cancelar.isPending}
              onClick={() => cancelar.mutate(r.id)}
            >
              {t("Cancelar retorno")}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
