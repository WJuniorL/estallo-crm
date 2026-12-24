/**
 * Convite de time, em PT-BR, sem React Email. Devolve subject/html/text.
 * O visual vem de `./base.ts`; o único asset externo é o logo.
 *
 * É o PRIMEIRO artefato que um usuário novo recebe do sistema — e chegava com
 * o nome do NOSSO produto em vez do da instalação que convidou. A marca entra
 * resolvida (`marcaDaSaida(organizationId)`, classe A: há organização), e as
 * cores deixam de ser hexes inventados aqui: o botão usa o accent derivado e o
 * resto vem dos neutros da régua do produto.
 *
 * O LOGO entrou depois, e por um motivo medido: `MarcaDeSaida.logoUrl` era
 * campo morto — resolvido, entregue a este template e a nenhum outro, e
 * renderizado por ninguém. Um e-mail que diz o nome do revendedor mas mostra a
 * arte de ninguém é meia marca; e este é o e-mail que a pessoa abre antes de
 * ter visto qualquer tela do produto.
 */
import { rotuloDoPapel } from "@/lib/auth/types";
import type { MarcaDeSaida } from "@/lib/branding/saida";

import { apoio, botao, enderecoLongo, escapar, forte, montarFolha, paragrafo, titulo, type LogoDoEmail } from "./base";

export interface InviteEmailOptions {
  inviterName: string;
  orgName: string;
  acceptUrl: string;
  role: string;
  expiresAt: Date;
  /** A marca de quem convidou. Obrigatória — sem ela o e-mail não tem dono. */
  marca: MarcaDeSaida;
  /** Logo do produto (`logoDoProduto()`), para quando a marca não traz o seu. */
  logo?: LogoDoEmail | null;
}

export function buildInviteEmail(opts: InviteEmailOptions): {
  subject: string;
  html: string;
  text: string;
} {
  const expiresStr = opts.expiresAt.toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
  });
  const marca = opts.marca.nome;
  const subject = `${opts.inviterName} convidou você para a ${opts.orgName} no ${marca}`;

  const chamada = `Você foi convidado para a ${opts.orgName}`;
  const destino = escapar(opts.acceptUrl);

  const html = montarFolha({
    idioma: "pt-BR",
    titulo: chamada,
    previa: `${opts.inviterName} convidou você como ${rotuloDoPapel(opts.role)} no ${marca}.`,
    marca: opts.marca,
    logo: opts.logo,
    corpo: [
      titulo(chamada),
      paragrafo(
        `${escapar(opts.inviterName)} convidou você como ${forte(escapar(rotuloDoPapel(opts.role)))} no ${escapar(marca)}.`,
        28,
      ),
      botao({ rotulo: "Aceitar convite", href: destino, marca: opts.marca }, 16),
      apoio(`Este link expira em ${forte(expiresStr)}.`, 32),
      apoio(`Ou copie e cole este link no navegador:<br>${enderecoLongo(destino)}`),
    ],
    rodape: ["Se você não esperava este convite, pode ignorá-lo."],
  });

  const text = [
    `Você foi convidado para a ${opts.orgName} como ${rotuloDoPapel(opts.role)} no ${marca}.`,
    "",
    `Aceitar: ${opts.acceptUrl}`,
    "",
    `Expira em ${expiresStr}.`,
  ].join("\n");

  return { subject, html, text };
}
