"use client";

import { Button } from "@/components/ui/button";
import { useT } from "@/hooks/i18n/useT";
import { CaretLeft } from "@/lib/ui/icons";

import { IconeOtis } from "./IconeOtis";

/**
 * O cabeçalho da conversa com o Otis dentro do Inbox. Não é o `ConversationHeader`:
 * assumir, transferir, encerrar e ficha de contato não existem para o assistente.
 */
export function CabecalhoDoOtis({ onVoltar }: { onVoltar: () => void }) {
  const t = useT();
  return (
    <header className="flex shrink-0 items-center gap-2.5 border-b border-border px-3 py-2.5">
      <Button
        variant="ghost"
        size="icon"
        className="size-9 min-[851px]:hidden"
        aria-label={t("Conversas")}
        onClick={onVoltar}
      >
        <CaretLeft size={16} aria-hidden />
      </Button>
      <IconeOtis size={36} />
      <span className="min-w-0">
        <h2 className="truncate text-sm font-semibold text-foreground">Otis</h2>
        <p className="truncate text-xs text-muted-foreground">{t("Assistente. Só você vê esta conversa.")}</p>
      </span>
    </header>
  );
}
