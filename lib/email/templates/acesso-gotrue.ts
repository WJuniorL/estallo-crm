import type { MarcaDeSaida } from "@/lib/branding/saida";

import { apoio, botao, enderecoLongo, escapar, montarFolha, paragrafo, titulo } from "./base";

/**
 * Os dois e-mails de ACESSO — confirmar conta e redefinir senha — no formato
 * que o GoTrue renderiza.
 *
 * ─── POR QUE ISTO É DIFERENTE DE `invite.ts` ────────────────────────────────
 *
 * O convite de time é montado e ENVIADO por nós. Estes dois não: quem os
 * renderiza e envia é o GoTrue, um processo de terceiro. Nós só entregamos o
 * MOLDE, e ele preenche `{{ .RedirectTo }}` e `{{ .TokenHash }}` na hora do
 * envio. Por isso a saída aqui é uma string de template Go, não um e-mail
 * pronto — e por isso as chaves duplas NÃO passam por escape: elas são sintaxe
 * do renderizador, não dado.
 *
 * ─── POR QUE `token_hash` E NÃO `{{ .ConfirmationURL }}` ────────────────────
 *
 * O modelo PADRÃO do GoTrue linka para `/auth/v1/verify`, que devolve um `code`
 * PKCE. O verificador desse code vive num cookie `SameSite=Strict`
 * (`lib/supabase/server.ts`), e clique vindo de webmail é navegação
 * cross-site: o cookie não viaja, `exchangeCodeForSession` falha, e a conta é
 * confirmada sem que a sessão feche. `token_hash` não depende de cookie nenhum.
 *
 * Medido numa instalação self-hosted em 2026-09-10: com o modelo padrão, o
 * `api_audit_log` registrava `auth.email_link_rejected` com
 * `"PKCE code verifier not found in storage"`; com estes moldes, o mesmo fluxo
 * fecha a sessão.
 *
 * ─── `&`, NUNCA `?` ────────────────────────────────────────────────────────
 *
 * `.RedirectTo` já chega com `?type=` embutido — `signUp.ts` e
 * `requestPasswordReset.ts` o anexam de propósito, porque é o único jeito de o
 * `type` sobreviver ao hop pelo GoTrue no outro formato. Um `?` aqui duplicaria
 * o separador e o parser de URL do browser pararia de reconhecer `token_hash`.
 */

export type ModeloDeAcesso = "confirmation" | "recovery";

export const MODELOS_DE_ACESSO: readonly ModeloDeAcesso[] = ["confirmation", "recovery"];

/** O texto de cada modelo. Assunto entra no `GOTRUE_MAILER_SUBJECTS_*`. */
const COPIA: Record<ModeloDeAcesso, { assunto: (marca: string) => string; titulo: string; corpo: (marca: string) => string; botao: string; rodape: string }> = {
  confirmation: {
    assunto: (marca) => `Confirme seu e-mail · ${marca}`,
    titulo: "Confirme seu e-mail",
    corpo: (marca) =>
      `Sua conta no ${marca} está quase pronta. Clique no botão abaixo para confirmar seu e-mail e ativar sua conta.`,
    botao: "Confirmar e-mail",
    rodape: "Se você não criou esta conta, ignore este e-mail.",
  },
  recovery: {
    assunto: (marca) => `Redefinir sua senha · ${marca}`,
    titulo: "Redefinir sua senha",
    corpo: (marca) =>
      `Recebemos um pedido para redefinir a senha da sua conta no ${marca}. Clique no botão abaixo para escolher uma nova.`,
    botao: "Definir nova senha",
    rodape:
      "Se não foi você quem pediu, ignore este e-mail — sua senha continua a mesma.",
  },
};

export function assuntoDoModelo(modelo: ModeloDeAcesso, marca: MarcaDeSaida): string {
  return COPIA[modelo].assunto(marca.nome);
}

/**
 * O molde, com a marca da INSTALAÇÃO já aplicada.
 *
 * O visual vem de `./base.ts`. Quem serve o molde passa o logo do produto, em
 * URL absoluta: a identidade fixa não tem logo no banco (`marcaDaSaida` devolve
 * null) e e-mail não resolve endereço relativo.
 */
export function montarTemplateDeAcesso(
  modelo: ModeloDeAcesso,
  marca: MarcaDeSaida,
  logoPadraoUrl?: string,
  logoEscuroUrl?: string,
): string {
  const t = COPIA[modelo];
  const corpo = t.corpo(marca.nome);

  // `&`, nunca `?`: `.RedirectTo` já chega com `?type=` (app/actions/auth/signUp.ts).
  // Sem escape: é sintaxe do GoTrue, não dado.
  const destino = "{{ .RedirectTo }}&token_hash={{ .TokenHash }}";

  return montarFolha({
    idioma: "pt-BR",
    titulo: t.titulo,
    previa: corpo,
    marca,
    logo: logoPadraoUrl ? { claro: logoPadraoUrl, escuro: logoEscuroUrl } : null,
    corpo: [
      titulo(t.titulo),
      paragrafo(escapar(corpo), 28),
      botao({ rotulo: t.botao, href: destino, marca }, 32),
      apoio(`Se o botão não funcionar, copie e cole este link no navegador:<br>${enderecoLongo(destino)}`),
    ],
    rodape: [t.rodape],
  });
}
