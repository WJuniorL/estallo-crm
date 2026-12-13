"use client";

import { useState, type RefObject } from "react";
import { usePathname, useRouter } from "next/navigation";

import { useChatSuspenso } from "@/components/chat-suspenso/ChatSuspensoContext";
import { useAuth } from "@/hooks/auth/AuthProvider";
import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";
import { showApiError } from "@/components/feedback/ApiErrorToast";
import { usePecaDoRodape, type PecaDoRodape } from "@/lib/ui/rodape-ocupado";
import { cn } from "@/lib/utils";

import { IconeOtisComExpressao } from "./IconeOtis";

/**
 * O que o botão flutuante ocupa no rodapé (`bottom-4` mais `size-12`): a casca e
 * as telas de altura fixa descontam isso, e ele não cobre conteúdo nem ação. Sem
 * piso de altura: escondido no celular, ele mede zero.
 */
const BOTAO_FLUTUANTE: PecaDoRodape = { dono: "components/otis/BotaoOtis.tsx", distancia: 16, altura: 0 };
const NA_BARRA: PecaDoRodape = { dono: "components/otis/BotaoOtis.tsx#aba", distancia: 0, altura: 0 };

/**
 * O BOTÃO DO OTIS. Abre a conversa de quem está logado com o assistente: no
 * chat suspenso em qualquer tela; no Inbox, dentro do próprio Inbox.
 *
 * No computador flutua no canto inferior direito. No celular é a última vaga da
 * barra de baixo (`variante="aba"`): flutuando ali ele cobriria o composer.
 */
export function BotaoOtis({ variante, semCoins = false }: { variante: "flutuante" | "aba"; semCoins?: boolean }) {
  const t = useT();
  const router = useRouter();
  const pathname = usePathname();
  const chat = useChatSuspenso();
  const { user } = useAuth();
  const [abrindo, setAbrindo] = useState(false);
  const ancora = usePecaDoRodape(variante === "aba" ? NA_BARRA : BOTAO_FLUTUANTE);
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
      ref={aba ? undefined : (ancora as unknown as RefObject<HTMLButtonElement>)}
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
      {aba && <span className="w-full truncate text-center text-[10px] leading-tight">Otis</span>}
    </button>
  );
}
