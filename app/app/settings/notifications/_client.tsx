"use client";

import { useT } from "@/hooks/i18n/useT";

import { useSyncExternalStore } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { useNotificationPermission } from "@/hooks/notifications/useNotificationPermission";
import { apiClient } from "@/lib/api/client";
import {
  CATEGORIAS_DE_EMAIL,
  NOTIFY_UI_CATEGORIES,
  assinarPrefs,
  getPrefsSnapshot,
  getPrefsSnapshotDoServidor,
  gravarCanal,
  type NotifyCategory,
  type NotifyChannelPref,
} from "@/lib/notifications/prefs";

const LABELS: Record<NotifyCategory, string> = {
  message: "Nova mensagem",
  lead_assigned: "Lead atribuído a você",
  lead_won: "Lead ganho",
  lead_lost: "Lead perdido",
  mention: "Você foi mencionado",
  call_inbound: "Ligação recebida",
  handoff: "Precisa de uma pessoa",
  otis_coins: "Otis Coins",
};

const AJUDA: Partial<Record<NotifyCategory, string>> = {
  handoff: "Quando o assistente passa a conversa para alguém da equipe.",
  otis_coins: "Quando o saldo está acabando ou acaba. Só administradores e gerentes recebem.",
};

type EmailPrefs = { categorias: string[]; disponivel: boolean };
const temEmail = (cat: NotifyCategory) => (CATEGORIAS_DE_EMAIL as readonly string[]).includes(cat);

export function NotificationPrefsClient() {
  const t = useT();
  const { permission, request } = useNotificationPermission();
  const prefs = useSyncExternalStore(assinarPrefs, getPrefsSnapshot, getPrefsSnapshotDoServidor);
  const denied = permission === "denied";
  const unsupported = permission === "unsupported";
  const qc = useQueryClient();
  const { data: email } = useQuery({
    queryKey: ["notificacoes-email"],
    queryFn: () => apiClient.get<{ data: EmailPrefs }>("/api/v1/notifications/email").then((r) => r.data),
  });
  const gravarEmail = useMutation({
    mutationFn: (categorias: string[]) =>
      apiClient.put<{ data: { categorias: string[] } }>("/api/v1/notifications/email", { categorias }),
    onMutate: (categorias) => {
      const antes = qc.getQueryData<EmailPrefs>(["notificacoes-email"]);
      if (antes) qc.setQueryData<EmailPrefs>(["notificacoes-email"], { ...antes, categorias });
      return { antes };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.antes) qc.setQueryData(["notificacoes-email"], ctx.antes);
      toast.error(t("Não foi possível salvar. Tente de novo."));
    },
  });

  function onToggleEmail(category: NotifyCategory, on: boolean) {
    const atual = new Set(email?.categorias ?? []);
    if (on) atual.add(category);
    else atual.delete(category);
    gravarEmail.mutate([...atual]);
  }

  async function onToggle(category: NotifyCategory, channel: NotifyChannelPref, on: boolean) {
    if (channel === "push" && on) {
      if (permission !== "granted") {
        const next = await request();
        if (next !== "granted") return;
      }
    }
    gravarCanal(category, channel, on);
  }

  return (
    <Card className="p-0">
      <table className="w-full text-sm">
        <thead className="border-b">
          <tr>
            <th className="px-4 py-3 text-left font-medium">{t("Categoria")}</th>
            <th className="px-4 py-3 text-center font-medium">Email</th>
            <th className="px-4 py-3 text-center font-medium">In-app</th>
            <th className="px-4 py-3 text-center font-medium">Push</th>
          </tr>
        </thead>
        <tbody>
          {NOTIFY_UI_CATEGORIES.map((cat) => (
            <tr key={cat} className="border-b last:border-0">
              <td className="px-4 py-3">
                {t(LABELS[cat])}
                {AJUDA[cat] ? <p className="mt-1 text-xs text-muted-foreground">{t(AJUDA[cat])}</p> : null}
                {cat === "message" && denied ? (
                  <p className="mt-1 text-xs text-muted-foreground">
                    {t(
                      "O navegador bloqueou as notificações. Libere-as nas configurações do site e recarregue.",
                    )}
                  </p>
                ) : null}
              </td>
              <td className="px-4 py-3 text-center">
                {temEmail(cat) ? (
                  <Switch
                    checked={email?.categorias.includes(cat) ?? false}
                    disabled={!email?.disponivel}
                    onCheckedChange={(on) => onToggleEmail(cat, on)}
                    aria-label={`${t(LABELS[cat])} via email`}
                  />
                ) : (
                  <span className="text-muted-foreground" title={t("Não disponível por e-mail")}>
                    —
                  </span>
                )}
              </td>
              <td className="px-4 py-3 text-center">
                <Switch
                  checked={prefs[cat].in_app}
                  onCheckedChange={(on) => void onToggle(cat, "in_app", on)}
                  aria-label={`${t(LABELS[cat])} via in_app`}
                />
              </td>
              <td className="px-4 py-3 text-center">
                <Switch
                  checked={prefs[cat].push}
                  disabled={denied || unsupported}
                  onCheckedChange={(on) => void onToggle(cat, "push", on)}
                  aria-label={`${t(LABELS[cat])} via push`}
                  data-testid={cat === "message" ? (prefs.message.push ? "alerts-toggle" : "alerts-enable") : undefined}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}
