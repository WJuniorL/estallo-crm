"use client";
/**
 * Assinatura do emissor (#2066): a porta de `settings.assinatura_mensagens`.
 * Sem este cartão o recurso só ligava por SQL. A regra mora em
 * `lib/messaging/assinatura.ts`; a gravação, em `/api/v1/settings/assinatura`.
 */
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Grupo, Linha, Painel, Salvar } from "@/components/configuracoes/PaginaDeConfiguracao";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { apiClient } from "@/lib/api/client";
import { useT } from "@/hooks/i18n/useT";

export interface AssinaturaConfig {
  humanos: boolean;
  ia: boolean;
  nome_ia: string;
}

export function AssinaturaForm({ initial }: { initial: AssinaturaConfig }) {
  const t = useT();
  const [form, setForm] = useState(initial);
  const [salvo, setSalvo] = useState(initial);
  const [isPending, startTransition] = useTransition();
  const sujo = JSON.stringify(form) !== JSON.stringify(salvo);

  function salvar(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      try {
        await apiClient.patch("/api/v1/settings/assinatura", form);
        setSalvo(form);
        toast.success(t("Assinatura salva."));
      } catch (err) {
        toast.error(err instanceof Error ? t(err.message) : t("Não consegui salvar."));
      }
    });
  }

  const opcoes = [
    {
      chave: "humanos" as const,
      titulo: "Assinar as mensagens dos atendentes",
      corpo: "Cada atendente aparece pelo próprio nome, com as iniciais em maiúscula.",
    },
    {
      chave: "ia" as const,
      titulo: "Assinar as mensagens da IA",
      corpo: "A IA aparece pelo nome abaixo, nunca pelo nome de um atendente.",
    },
  ];

  return (
    <form onSubmit={salvar} className="flex flex-col gap-5" data-testid="form-assinatura">
      <Grupo
        titulo={t("Quem fala aparece na mensagem?")}
        descricao={t("Ligado, a mensagem enviada ao cliente mostra em negrito, na primeira linha, o nome de quem escreveu. O histórico do CRM guarda o texto original. Campanhas, lembretes e integrações por token não levam assinatura.")}
      >
        <Painel>
          {opcoes.map((o) => (
            <Linha
              key={o.chave}
              titulo={t(o.titulo)}
              ajuda={t(o.corpo)}
              para={`assinatura-${o.chave}`}
              controle="chave"
            >
              <Switch
                id={`assinatura-${o.chave}`}
                data-testid={`assinatura-${o.chave}`}
                checked={form[o.chave]}
                disabled={isPending}
                onCheckedChange={(ligado) => setForm((f) => ({ ...f, [o.chave]: ligado }))}
              />
            </Linha>
          ))}
          <Linha
            titulo={t("Nome da IA")}
            ajuda={t("Sem asteriscos nem quebra de linha.")}
            para="assinatura-nome-ia"
          >
            <Input
              id="assinatura-nome-ia"
              value={form.nome_ia}
              maxLength={120}
              disabled={isPending}
              onChange={(e) => setForm((f) => ({ ...f, nome_ia: e.target.value }))}
            />
          </Linha>
        </Painel>
      </Grupo>
      <Salvar salvando={isPending} sujo={sujo} rotulo={t("Salvar assinatura")} />
    </form>
  );
}
