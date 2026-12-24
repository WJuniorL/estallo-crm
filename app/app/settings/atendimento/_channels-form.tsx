"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";

import { Grupo, Linha, Painel } from "@/components/configuracoes/PaginaDeConfiguracao";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";
import { nomeDoCanal } from "@/lib/channels/estado";
import type { ChannelRoutingSettings } from "@/lib/routing/channel-policies";

const ESTADO_DO_NUMERO = {
  legacy_unconfigured: "Usa todos os atendentes elegíveis da organização.",
  restricted_empty: "Ninguém configurado — as conversas ficarão na fila.",
  restricted: "Somente as pessoas selecionadas recebem este número.",
} as const;

/** Um painel por número: o card que nasce sozinho e quem recebe as conversas dele. */
export function ChannelRoutingForm({ initial }: { initial: ChannelRoutingSettings }) {
  const t = useT();
  const router = useRouter();
  const [channels, setChannels] = useState(initial.channels);
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");

  type Numero = (typeof channels)[number];
  const trocar = (id: string, mudanca: (c: Numero) => Partial<Numero>) =>
    setChannels((current) => current.map((c) => (c.id === id ? { ...c, ...mudanca(c) } : c)));

  async function save(id: string, reset: boolean) {
    setBusy(id);
    setFeedback("");
    try {
      const response = await fetch("/api/v1/settings/routing/channels", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channel_session_id: id,
          user_ids: channels.find((c) => c.id === id)?.user_ids ?? [],
          reset,
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        setFeedback(t(result.error?.message ?? "Não foi possível salvar. Tente novamente."));
        return;
      }
      trocar(id, () => ({ mode: result.data.mode, user_ids: result.data.user_ids }));
      setFeedback(t("Responsáveis salvos."));
      router.refresh();
    } catch {
      setFeedback(t("Não foi possível salvar. Tente novamente."));
    } finally {
      setBusy(null);
    }
  }

  /** O interruptor vale na hora: mostra a escolha e volta atrás se o servidor recusar. */
  async function ligarCard(id: string, ligado: boolean) {
    trocar(id, () => ({ card_automatico: ligado }));
    try {
      await apiClient.patch(`/api/v1/channel-sessions/${id}/card-automatico`, { ligado });
      toast.success(
        t(
          ligado
            ? "O card volta a nascer sozinho neste número."
            : "Este número não cria mais card sozinho.",
        ),
      );
    } catch (err) {
      trocar(id, () => ({ card_automatico: !ligado }));
      toast.error(
        err instanceof Error ? t(err.message) : t("Não foi possível salvar. Tente novamente."),
      );
    }
  }

  return (
    <Grupo
      titulo={t("Cada número da empresa")}
      descricao={t("A capacidade e o horário de cada pessoa valem para todos os números. A distribuição automática respeita os responsáveis de cada canal.")}
    >
      {!channels.length && (
        <Painel className="p-5 text-sm">
          <Link className="underline" href="/app/connections">
            {t("Conecte um número para escolher os responsáveis.")}
          </Link>
        </Painel>
      )}
      <div className="flex flex-col gap-4">
        {channels.map((channel) => (
          <fieldset key={channel.id} disabled={busy !== null} className="min-w-0">
            <legend className="sr-only">{t(nomeDoCanal(channel))}</legend>
            <Painel>
              <div aria-hidden className="flex flex-wrap items-baseline gap-x-2 px-5 py-4">
                <span className="font-display text-sm font-semibold">
                  {t(nomeDoCanal(channel))}
                </span>
                {channel.display_name && channel.phone_number && (
                  <span className="text-[13px] text-muted-foreground">{channel.phone_number}</span>
                )}
              </div>
              <Linha
                titulo={t("Criar card automaticamente no primeiro contato")}
                ajuda={t("Desligado, o card é criado pela IA ou pela equipe quando houver interesse de compra. A conversa continua chegando no Atendimento. Campanha com funil escolhido sempre cria o card.")}
                para={`card-automatico-${channel.id}`}
                controle="chave"
              >
                <Switch
                  id={`card-automatico-${channel.id}`}
                  data-testid="card-automatico"
                  checked={channel.card_automatico !== false}
                  onCheckedChange={(ligado) => void ligarCard(channel.id, ligado)}
                />
              </Linha>
              <Linha
                titulo={t("Quem recebe as conversas deste número")}
                ajuda={
                  <span data-testid="channel-routing-state">
                    {t(ESTADO_DO_NUMERO[channel.mode])}
                  </span>
                }
                controle="largo"
              >
                <div className="grid gap-x-4 sm:grid-cols-2">
                  {initial.members.map((member) => (
                    <label
                      key={member.id}
                      className="flex min-h-10 cursor-pointer items-center gap-3 rounded-[10px] px-2 text-sm hover:bg-surface-elevated"
                    >
                      <input
                        type="checkbox"
                        className="h-4 w-4 shrink-0 accent-primary"
                        checked={channel.user_ids.includes(member.id)}
                        onChange={(e) =>
                          trocar(channel.id, (c) => ({
                            user_ids: e.target.checked
                              ? [...c.user_ids, member.id]
                              : c.user_ids.filter((id) => id !== member.id),
                          }))
                        }
                      />
                      <span className="min-w-0 truncate">{t(member.name)}</span>
                    </label>
                  ))}
                </div>
                {!initial.members.length && (
                  <p className="text-sm text-muted-foreground">
                    {t("Nenhum atendente ativo na equipe.")}
                  </p>
                )}
                <div className="mt-3 flex flex-wrap justify-end gap-2">
                  <Button variant="ghost" size="sm" onClick={() => void save(channel.id, true)}>
                    {t("Voltar ao padrão da organização")}
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => void save(channel.id, false)}>
                    {t(busy === channel.id ? "Salvando…" : "Salvar responsáveis")}
                  </Button>
                </div>
              </Linha>
            </Painel>
          </fieldset>
        ))}
      </div>
      <p role="status" aria-live="polite" className="mt-3 text-sm">
        {feedback}
      </p>
    </Grupo>
  );
}
