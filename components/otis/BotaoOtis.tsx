"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { useRouter } from "@/hooks/navegacao/useRouter";

import { useChatSuspenso } from "@/components/chat-suspenso/ChatSuspensoContext";
import { useAuth } from "@/hooks/auth/AuthProvider";
import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";
import { showApiError } from "@/components/feedback/ApiErrorToast";
import { cn } from "@/lib/utils";

import { IconeOtisComExpressao } from "./IconeOtis";

/**
 * O BOTÃO DO OTIS. Abre a conversa de quem está logado com o assistente: no
 * chat suspenso em qualquer tela; no Inbox, dentro do próprio Inbox.
 *
 * No computador flutua no canto inferior direito, POR CIMA do conteúdo: ele não
 * reserva faixa no rodapé (não se registra em `lib/ui/rodape-ocupado`). Reservar
 * 16px + os 48px dele deixava 64px vazios no fim de toda tela — o funil, que mede
 * a própria altura, ficava com uma linha em branco. No celular é a última vaga da
 * barra de baixo (`variante="aba"`): flutuando ali ele cobriria o composer.
 */
export function BotaoOtis({ variante, semCoins = false }: { variante: "flutuante" | "aba"; semCoins?: boolean }) {
  const t = useT();
  const router = useRouter();
  const pathname = usePathname();
  const chat = useChatSuspenso();
  const { user } = useAuth();
  const [abrindo, setAbrindo] = useState(false);
  // Suporte acompanhando a empresa não é membro dela: não tem conversa própria.
  if (user.support) return null;

  async function abrir() {
    setAbrindo(true);
    try {
      const { data } = await apiClient.post<{ data: { conversation_id: string } }>("/api/v1/otis/conversa", {});
      if (chat && !pathname.startsWith("/app/inbox")) chat.abrir(data.conversation_id);
      else router.push(`/app/inbox?id=${data.conversation_id}`);
    } catch (err) {
      showApiError(err);
    } finally {
      setAbrindo(false);
    }
  }

  const aba = variante === "aba";
  return (
    <button
      type="button"
      onClick={() => void abrir()}
      disabled={abrindo}
      aria-label={t("Conversar com o Otis")}
      title={t("Conversar com o Otis")}
      data-botao-otis={variante}
      className={cn(
        "focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-60",
        aba
          ? "flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-md px-1 py-1 text-muted-foreground"
          : "fixed bottom-4 right-4 z-30 hidden size-12 items-center justify-center rounded-full border border-border bg-background shadow-lg transition-transform hover:scale-105 motion-reduce:transition-none md:flex",
      )}
    >
      <IconeOtisComExpressao size={aba ? 22 : 40} semCoins={semCoins} />
      {aba && <span className="w-full truncate text-center text-[12px] leading-tight">Otis</span>}
    </button>
  );
}
