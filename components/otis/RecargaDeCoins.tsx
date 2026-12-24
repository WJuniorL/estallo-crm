"use client";

import Image from "next/image";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";
import { ApiError } from "@/lib/api/types";
import { PACOTES_DE_RECARGA } from "@/lib/otis/pacotes";
import { randomId } from "@/lib/random-id";

interface Props {
  admin: boolean;
  /** Falso com a chave de teste para quem não administra a plataforma. */
  disponivel: boolean;
  /** A chave de pagamento conectada é de teste: nada é cobrado de verdade. */
  teste: boolean;
  /** Como a pessoa voltou do pagamento. */
  retorno: "paga" | "cancelada" | null;
}

/** Código da API → frase do dicionário. Nunca a `message` do servidor, que não é traduzida. */
const FRASE_DO_ERRO: Record<string, string> = {
  recarga_indisponivel: "A recarga ainda não está disponível.",
  sem_saldo_de_coins: "Sua empresa não usa Otis Coins: não há o que recarregar.",
  provedor_nao_conectado: "O administrador do sistema ainda não conectou a cobrança.",
  checkout_em_preparo: "Já estamos gerando o seu link de pagamento. Aguarde alguns segundos.",
  rate_limited: "Muitas tentativas seguidas. Aguarde um minuto e tente de novo.",
  provedor_indisponivel: "O provedor de pagamento não respondeu. Nada mudou; tente de novo em alguns minutos.",
  provedor_recusou: "O provedor de pagamento recusou o pedido. Fale com quem administra o sistema.",
  forbidden_role: "Peça ao administrador para recarregar os Otis Coins.",
  org_suspended: "A conta desta empresa está suspensa.",
  mfa_required: "Esta sessão precisa da verificação em duas etapas. Entre novamente com o código do aplicativo.",
};
const FRASE_GENERICA = "Não foi possível gerar o link de pagamento.";

/** A recarga em `/app/ai/usage`. A recusa de quem não é administrador mora na rota. */
export function RecargaDeCoins({ admin, disponivel, teste, retorno }: Props) {
  const t = useT();
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  async function comprar(pacote: string) {
    setOcupado(pacote);
    setErro(null);
    try {
      const r = await apiClient.post<{ data: { url: string } }>(
        "/api/v1/otis/recarga/checkout",
        { pacote },
        { idempotencyKey: randomId() },
      );
      window.location.assign(r.data.url);
    } catch (e) {
      const codigo = e instanceof ApiError ? e.code : "";
      setErro(t(FRASE_DO_ERRO[codigo] ?? FRASE_GENERICA));
      setOcupado(null);
    }
  }

  return (
    <Card id="recarga" className="relative flex flex-col gap-3 p-4 sm:pr-40">
      <div className="flex min-h-14 items-center gap-3 sm:min-h-0">
        <h2 className="flex-1 text-base font-semibold">{t("Recarregar Otis Coins")}</h2>
        <Image
          src="/otis/otis-tronco-otiscoins.webp"
          alt=""
          width={247}
          height={256}
          className="h-14 w-auto shrink-0 sm:absolute sm:right-5 sm:top-1/2 sm:h-28 sm:max-h-[calc(100%-2rem)] sm:-translate-y-1/2"
          unoptimized
        />
      </div>
      {retorno === "paga" && (
        <p role="status" className="text-sm font-medium">
          {t("Pedido recebido. Os coins entram no saldo quando o pagamento é confirmado: no cartão, em instantes; no Pix ou boleto, pode demorar mais. Atualize a página para conferir.")}
        </p>
      )}
      {retorno === "cancelada" && (
        <p role="status" className="text-sm font-medium">
          {t("Pagamento não concluído. Nada foi cobrado.")}
        </p>
      )}
      {!disponivel ? (
        <p className="text-sm text-muted-foreground">{t("A recarga ainda não está disponível.")}</p>
      ) : admin ? (
        <>
          {teste && (
            <p className="text-sm text-muted-foreground">
              {t("Pagamento em modo de teste: nenhuma cobrança real é feita.")}
            </p>
          )}
          <p className="text-sm text-muted-foreground">{t("Pagamento único. Os coins da recarga não expiram.")}</p>
          <div className="flex flex-wrap gap-2">
            {PACOTES_DE_RECARGA.map((p) => (
              <Button key={p.id} variant="outline" disabled={ocupado !== null} carregando={ocupado !== null} onClick={() => void comprar(p.id)}>
                {p.coins.toLocaleString("pt-BR")} OC ·{" "}
                {(p.precoCents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
              </Button>
            ))}
          </div>
          {erro && (
            <p role="alert" className="text-sm text-error-fg">
              {erro}
            </p>
          )}
        </>
      ) : (
        <p className="text-sm text-muted-foreground">{t("Peça ao administrador para recarregar os Otis Coins.")}</p>
      )}
    </Card>
  );
}
