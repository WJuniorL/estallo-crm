"use client";

import { Grupo, Linha, Painel } from "@/components/configuracoes/PaginaDeConfiguracao";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useT } from "@/hooks/i18n/useT";

import { MensagemDeErro } from "./AbaDestino";
import type { PropsDaAba } from "./EditorDoFormulario";

export function AbaAposEnvio({ form, mudarConfig, erro }: PropsDaAba) {
  const t = useT();
  const { apos } = form.config;
  const mudar = (parte: Partial<typeof apos>) => mudarConfig({ apos: { ...apos, ...parte } });
  return (
    <div className="mx-auto flex max-w-[1040px] flex-col gap-8 pt-2">
      <Grupo titulo={t("Captura via WhatsApp")}>
        <Painel>
          <Linha
            titulo={t("Rastrear links WhatsApp")}
            para="form-whatsapp"
            controle="chave"
            ajuda={t("O formulário não aparece fixo na página. Ao clicar em qualquer link WhatsApp do site (wa.me, api.whatsapp.com etc.), abrimos este formulário em popup. Depois do envio, o visitante é redirecionado ao WhatsApp que ele clicou em uma nova aba.")}
          >
            <Switch id="form-whatsapp" checked={apos.rastrear_whatsapp} onCheckedChange={(v) => mudar({ rastrear_whatsapp: v })} />
          </Linha>
        </Painel>
      </Grupo>
      <Grupo titulo={t("Após o envio")}>
        <Painel>
          <Linha titulo={t("Mensagem de sucesso")} para="form-mensagem" controle="largo">
            <Input
              id="form-mensagem"
              value={apos.mensagem}
              maxLength={400}
              aria-invalid={erro("config", "apos", "mensagem") ? true : undefined}
              onChange={(e) => mudar({ mensagem: e.target.value })}
            />
            <MensagemDeErro>{erro("config", "apos", "mensagem")}</MensagemDeErro>
          </Linha>
          <Linha titulo={t("URL de redirecionamento (opcional)")} para="form-redirecionar" controle="largo">
            <Input
              id="form-redirecionar"
              type="url"
              value={apos.redirecionar_para ?? ""}
              placeholder="https://meusistema.com/obrigado"
              aria-invalid={erro("config", "apos", "redirecionar_para") ? true : undefined}
              onChange={(e) => mudar({ redirecionar_para: e.target.value.trim() || null })}
            />
            <MensagemDeErro>{erro("config", "apos", "redirecionar_para")}</MensagemDeErro>
            <p className="mt-1.5 text-[13px] text-muted-foreground">
              {apos.rastrear_whatsapp && apos.redirecionar_para
                ? t("Vale para quem responde pelo link público. No popup do WhatsApp, a pessoa segue para a conversa.")
                : t("Abre em uma nova aba após o envio; a página atual permanece aberta.")}
            </p>
          </Linha>
          <Linha titulo={t("Webhook externo (opcional)")} para="form-webhook" controle="largo">
            <Input
              id="form-webhook"
              type="url"
              value={apos.webhook_url ?? ""}
              placeholder="https://..."
              aria-invalid={erro("config", "apos", "webhook_url") ? true : undefined}
              onChange={(e) => mudar({ webhook_url: e.target.value.trim() || null })}
            />
            <MensagemDeErro>{erro("config", "apos", "webhook_url")}</MensagemDeErro>
            <p className="mt-1.5 text-[13px] text-muted-foreground">
              {t("Cada resposta também é enviada para este endereço. Use para n8n, Zapier ou outro sistema.")}
            </p>
          </Linha>
        </Painel>
      </Grupo>
    </div>
  );
}
