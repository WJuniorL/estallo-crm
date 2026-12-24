/**
 * O follow-up do teste grátis: carta curta, de pessoa para pessoa, com dois
 * caminhos — assinar ou chamar a equipe no WhatsApp. O texto vem pronto de
 * `lib/cobranca/follow-up-do-teste.ts`; aqui é só a montagem.
 */
import { linkDoWhatsappDaEquipe } from "@/lib/branding";
import type { MarcaDeSaida } from "@/lib/branding/saida";
import type { FollowUpDoTeste } from "@/lib/cobranca/follow-up-do-teste";
import type { Idioma } from "@/lib/i18n/idiomas";

import { botao, escapar, forte, lista, montarFolha, painel, paragrafo, titulo, type LogoDoEmail } from "./base";

export function buildFollowUpDoTeste(o: {
  texto: FollowUpDoTeste;
  /** Checkout em aberto ou a tela Plano e cobrança. */
  hrefDoPlano: string;
  marca: MarcaDeSaida;
  logo?: LogoDoEmail | null;
  rodape: string;
  idioma: Idioma;
}): { subject: string; html: string; text: string } {
  const t = o.texto;
  const whatsapp = linkDoWhatsappDaEquipe(t.mensagemNoWhatsapp);
  const html = montarFolha({
    idioma: o.idioma,
    titulo: t.assunto,
    previa: t.abertura,
    marca: o.marca,
    logo: o.logo,
    corpo: [
      titulo(t.assunto),
      paragrafo(escapar(t.saudacao)),
      paragrafo(escapar(t.abertura), t.prazo ? 24 : 16),
      t.prazo ? painel(escapar(t.prazo), "aviso") : "",
      paragrafo(escapar(t.antesDasDores)),
      lista(t.dores.map(escapar)),
      paragrafo(forte(escapar(t.virada))),
      paragrafo(escapar(t.convite), 28),
      botao({ rotulo: t.botao, href: escapar(o.hrefDoPlano), marca: o.marca }, 36),
      paragrafo(escapar(t.duvida), 20),
      botao({ rotulo: t.botaoDoWhatsapp, href: escapar(whatsapp), marca: o.marca, secundario: true }, 32),
      paragrafo(escapar(t.assinatura)),
    ],
    rodape: [o.rodape],
  });
  const text = [
    t.saudacao, "", t.abertura, "",
    ...(t.prazo ? [t.prazo, ""] : []),
    t.antesDasDores, ...t.dores.map((d) => `- ${d}`), "",
    t.virada, "", t.convite, "",
    `${t.botao}: ${o.hrefDoPlano}`, "",
    t.duvida, `${t.botaoDoWhatsapp}: ${whatsapp}`, "",
    t.assinatura, "", o.rodape,
  ].join("\n");
  return { subject: t.assunto, html, text };
}
