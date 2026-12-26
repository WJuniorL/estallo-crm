"use client";

import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useT } from "@/hooks/i18n/useT";
import { copyToClipboard } from "@/lib/clipboard";
import type { Formulario } from "@/lib/forms/definicao";
import { ArrowSquareOut, Copy, Warning } from "@/lib/ui/icons";

/** O endereço sai da página aberta: é o único que comprovadamente responde. */
const origem = () => (typeof window === "undefined" ? "" : window.location.origin);
export const linkDoFormulario = (token: string) => `${origem()}/f/${token}`;
export const htmlDoFormulario = (token: string) =>
  `<div data-estallo-form="${token}"></div>\n<script src="${origem()}/embed/formulario.js" async></script>`;

export function CompartilharFormulario({
  form,
  onOpenChange,
}: {
  form: Pick<Formulario, "name" | "token" | "is_active" | "config"> | null;
  onOpenChange: (aberto: boolean) => void;
}) {
  const t = useT();
  const copiar = async (texto: string, aviso: string) => {
    if (await copyToClipboard(texto)) toast.success(aviso);
    else toast.error(t("Não foi possível copiar — selecione e copie manualmente."));
  };
  const link = form ? linkDoFormulario(form.token) : "";
  const html = form ? htmlDoFormulario(form.token) : "";
  return (
    <Dialog open={!!form} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t("Compartilhar formulário")}</DialogTitle>
          <DialogDescription>{form?.name}</DialogDescription>
        </DialogHeader>
        <div className="space-y-6">
          {form && !form.is_active && (
            <p className="flex items-start gap-2 rounded-lg bg-warning-bg p-3 text-sm text-warning-fg">
              <Warning size={18} aria-hidden className="mt-0.5 shrink-0" />
              {t("Este formulário está pausado. Quem abrir o link não consegue responder até você ativá-lo.")}
            </p>
          )}
          <section className="space-y-2">
            <h3 className="text-sm font-semibold">{t("Link público")}</h3>
            <p className="text-[13px] text-muted-foreground">
              {t("Uma página só com o formulário. Use na bio do Instagram, em anúncios ou no WhatsApp.")}
            </p>
            <div className="flex gap-2">
              <Input readOnly value={link} aria-label={t("Link público")} onFocus={(e) => e.target.select()} />
              <Button type="button" variant="secondary" onClick={() => void copiar(link, t("Link copiado."))}>
                <Copy /> {t("Copiar")}
              </Button>
            </div>
            <Button asChild variant="link" className="px-0">
              <a href={link} target="_blank" rel="noopener noreferrer">
                {t("Abrir formulário em nova aba")} <ArrowSquareOut />
              </a>
            </Button>
          </section>
          <section className="space-y-2">
            <h3 className="text-sm font-semibold">{t("HTML para o seu site")}</h3>
            <p className="text-[13px] text-muted-foreground">
              {t("Cole no lugar em que o formulário deve aparecer. Funciona em WordPress, Elementor, Webflow e qualquer site que aceite HTML.")}
            </p>
            <Textarea readOnly rows={4} value={html} aria-label={t("HTML para o seu site")} className="font-mono text-xs md:text-xs" onFocus={(e) => e.target.select()} />
            <Button type="button" variant="secondary" onClick={() => void copiar(html, t("HTML copiado."))}>
              <Copy /> {t("Copiar HTML")}
            </Button>
            <p className="text-[13px] text-muted-foreground">
              {form?.config.apos.rastrear_whatsapp
                ? t("Com o rastreio de WhatsApp ligado, o formulário não fica fixo na página: ele abre quando alguém clica num link do WhatsApp do seu site.")
                : t("O que você mudar aqui aparece no site sem precisar colar de novo.")}
            </p>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}
