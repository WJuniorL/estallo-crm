"use client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { showApiError } from "@/components/feedback/ApiErrorToast";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useChannelSessions } from "@/hooks/channels/useChannelSessions";
import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";
import { nomeDoCanal } from "@/lib/channels/estado";
import { outrosNumerosDoContato } from "@/lib/inbox/outros-numeros";
import { CaretDown, PlugsConnected } from "@/lib/ui/icons";

interface Props {
  contactId: string | null;
  channelSessionId: string;
  rotulo: string;
  podeTrocar: boolean;
}

/**
 * A conexão por onde a conversa envia, no cabeçalho. A conversa de WhatsApp é
 * uma só por contato (migration 0725): trocar de número muda só os próximos
 * envios, e o histórico mostra a troca entre as mensagens.
 */
export function ConexaoDaConversa({ contactId, channelSessionId, rotulo, podeTrocar }: Props) {
  const t = useT();
  const qc = useQueryClient();
  const { data: sessoes } = useChannelSessions();
  const outros = podeTrocar && contactId ? outrosNumerosDoContato(sessoes, channelSessionId) : [];

  const trocar = useMutation({
    mutationFn: (sessao: string) =>
      apiClient.post("/api/v1/conversations/open-with-contact", {
        contact_id: contactId,
        channel_session_id: sessao,
      }),
    onSuccess: (_r, sessao) => {
      const nova = outros.find((s) => s.id === sessao);
      toast.success(`${t("Conexão alterada para")} ${nova ? nomeDoCanal(nova, t) : ""}`.trim());
      qc.invalidateQueries({ queryKey: ["conversations"] });
      qc.invalidateQueries({ queryKey: ["messages"] });
    },
    onError: showApiError,
  });

  const cartao = (
    <span className="flex min-w-0 items-center gap-1">
      <PlugsConnected className="size-3 shrink-0" aria-hidden />
      <span className="truncate">{rotulo}</span>
      {outros.length > 0 && <CaretDown className="size-3 shrink-0" aria-hidden />}
    </span>
  );
  const classe =
    "inline-flex h-5 min-w-0 max-w-[11rem] items-center truncate rounded-md border px-1.5 text-[10px] text-muted-foreground";

  if (outros.length === 0)
    return (
      <span className={classe} title={`${t("Conexão")}: ${rotulo}`} data-testid="canal-da-conversa">
        {cartao}
      </span>
    );

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={`${classe} hover:bg-muted`}
        title={t("Trocar a conexão de envio")}
        data-testid="canal-da-conversa"
        disabled={trocar.isPending}
      >
        {cartao}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuLabel className="text-xs">{t("Enviar por")}</DropdownMenuLabel>
        {outros.map((s) => {
          const nome = nomeDoCanal(s, t);
          return (
            <DropdownMenuItem
              key={s.id}
              disabled={!s.conectado}
              onSelect={() => trocar.mutate(s.id)}
              data-testid={`trocar-conexao-${s.id}`}
            >
              <span className="flex flex-col">
                <span>{nome}</span>
                {s.phone_number && s.phone_number !== nome && (
                  <span className="text-xs text-muted-foreground">{s.phone_number}</span>
                )}
                {!s.conectado && <span className="text-xs text-destructive">{t("Desconectado")}</span>}
              </span>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
