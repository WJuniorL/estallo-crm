/**
 * A BASE VISUAL DOS E-MAILS: uma folha branca, sem cartão, e poucas peças que
 * cada template combina conforme a finalidade. Quem escreve um e-mail novo monta
 * com estas peças; não abre `<html>` por conta própria.
 *
 * As cores são as do Design System (`docs/design-system/02-palette-estallo.md`),
 * escritas em hex porque cliente de e-mail não resolve variável CSS. O teste ao
 * lado compara cada uma com `app/globals.css`: mudou a paleta, ele reprova aqui.
 *
 * ─── O QUE CADA CLIENTE EXIGE, E ONDE ISSO APARECE ─────────────────────────
 *
 * - Outlook de mesa (motor do Word): ignora `max-width`, `border-radius` e o
 *   padding de `<a>`. Por isso a folha tem `width` em pixel e o respiro do botão
 *   vai na célula (`mso-padding-alt`). A largura em pixel não estoura no celular
 *   porque a tabela de fora é `table-layout:fixed`, que dá sentido ao
 *   `max-width:100%`.
 * - GoTrue: renderiza com `html/template` do Go, que APAGA comentário HTML,
 *   inclusive o condicional `<!--[if mso]>`. Nada essencial pode morar nele.
 * - Gmail: descarta o `<style>` em alguns casos. Tudo o que importa é inline; o
 *   `<style>` só ajusta celular e tema escuro.
 * - Gmail no tema escuro inverte cor de fundo e não inverte imagem: a palavra
 *   escura do logo sumiria. Fundo em `linear-gradient` ele não inverte, e é o que
 *   segura a faixa branca atrás do logo.
 */
import { stop } from "@/lib/branding/rampa";
import { REGUA_DO_PRODUTO } from "@/lib/branding/regua-do-produto";
import { NEUTROS_DE_SAIDA, type MarcaDeSaida } from "@/lib/branding/saida";

/** O verde de ação do produto, no tema claro e no escuro. */
export const ACCENT_DO_PRODUTO = stop(REGUA_DO_PRODUTO.rampaDoProduto, REGUA_DO_PRODUTO.claro.indices.accent);
const ACCENT_NO_ESCURO = stop(REGUA_DO_PRODUTO.rampaDoProduto, REGUA_DO_PRODUTO.escuro.indices.accent);

/** Tokens do tema claro que `NEUTROS_DE_SAIDA` não cobre. */
export const CORES_DO_EMAIL = {
  superficie: "#ffffff",
  linhaForte: "#818199",
  aviso: "#92500b",
  avisoFundo: "#fff2dc",
  erro: "#a72b36",
  erroFundo: "#fce9ea",
} as const;

/** Tokens do tema escuro, para os clientes que respeitam `prefers-color-scheme`. */
export const CORES_DO_EMAIL_NO_ESCURO = {
  fundo: "#01000f",
  painel: "#1b1b31",
  texto: "#f5f5fa",
  suave: "#c5c5d7",
  linha: "#36364e",
  linhaForte: "#9494ad",
  aviso: "#ffd091",
  avisoFundo: "#503a23",
  erro: "#ffaab1",
  erroFundo: "#512d39",
} as const;

/**
 * Manrope é a fonte da marca, mas NÃO é baixada: buscar fonte de terceiro
 * entregaria o IP de quem abre o e-mail (inclusive o do titular que pediu os
 * próprios dados). Quem não a tem instalada vê a fonte do sistema.
 */
const FONTE = "Manrope,'Segoe UI','Helvetica Neue',Helvetica,Arial,sans-serif";
const FONTE_MONO = "'JetBrains Mono',Consolas,Menlo,'Courier New',monospace";

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escapar = (s: string): string => s.replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c);

/** Logo do produto, em URL absoluta. `escuro` é a versão para tema escuro. */
export interface LogoDoEmail {
  claro: string;
  escuro?: string | null;
}

// ─── Peças ─────────────────────────────────────────────────────────────────
//
// `html` é marcação pronta: quem chama já escapou o que veio de fora.

const linha = (html: string, abaixo: number) => `
        <tr><td style="padding:0 0 ${abaixo}px">${html}</td></tr>`;

/** "…a1b2" é um valor só: sem isto a tela estreita quebra a linha depois das reticências. */
const semQuebrarOFinalDaChave = (html: string) =>
  html.replace(/…\w+/g, (final) => `<span style="white-space:nowrap">${final}</span>`);

export const titulo = (texto: string): string =>
  linha(
    `<h1 class="e-titulo e-texto" style="margin:0;font-family:${FONTE};font-size:28px;line-height:36px;font-weight:600;letter-spacing:-0.4px;color:${NEUTROS_DE_SAIDA.texto}">${semQuebrarOFinalDaChave(escapar(texto))}</h1>`,
    20,
  );

export const paragrafo = (html: string, abaixo = 16): string =>
  linha(
    `<p class="e-texto" style="margin:0;font-family:${FONTE};font-size:16px;line-height:26px;color:${NEUTROS_DE_SAIDA.texto}">${html}</p>`,
    abaixo,
  );

/** Informação de apoio: prazo do link, link alternativo, situação. */
export const apoio = (html: string, abaixo = 16): string =>
  linha(
    `<p class="e-suave" style="margin:0;font-family:${FONTE};font-size:14px;line-height:22px;color:${NEUTROS_DE_SAIDA.suave}">${html}</p>`,
    abaixo,
  );

export const forte = (html: string): string => `<strong class="e-texto" style="font-weight:600;color:${NEUTROS_DE_SAIDA.texto}">${html}</strong>`;

export const codigo = (html: string): string => `<code style="font-family:${FONTE_MONO};font-size:13px">${html}</code>`;

/** Endereço comprido no meio do texto: quebra em qualquer ponto, nunca alarga a folha. */
export const enderecoLongo = (html: string): string =>
  `<span class="e-link" style="word-break:break-all;overflow-wrap:anywhere;color:${NEUTROS_DE_SAIDA.texto}">${html}</span>`;

/** Tabela, e não `<ul>`: o Outlook ignora o recuo da lista e desalinha o marcador. */
export const lista = (itens: string[]): string => {
  const estilo = `font-family:${FONTE};font-size:16px;line-height:26px;color:${NEUTROS_DE_SAIDA.texto}`;
  const itensHtml = itens
    .map(
      (html, i) =>
        `<tr><td class="e-suave" width="24" valign="top" style="${estilo};color:${NEUTROS_DE_SAIDA.suave};padding:${i === 0 ? 0 : 10}px 0 0">&bull;</td><td class="e-texto" valign="top" style="${estilo};padding:${i === 0 ? 0 : 10}px 0 0">${html}</td></tr>`,
    )
    .join("");
  return linha(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${itensHtml}</table>`, 20);
};

export type TomDoPainel = "neutro" | "aviso" | "erro";
const FUNDO_DO_PAINEL: Record<TomDoPainel, string> = {
  neutro: NEUTROS_DE_SAIDA.fundo,
  aviso: CORES_DO_EMAIL.avisoFundo,
  erro: CORES_DO_EMAIL.erroFundo,
};

/**
 * O único bloco com fundo. Separa o que a pessoa não pode deixar de ler: prazo e
 * consequência, orientação de segurança, o objeto do aviso.
 */
export const painel = (html: string, tom: TomDoPainel = "neutro"): string =>
  linha(
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td class="e-${tom} e-texto" bgcolor="${FUNDO_DO_PAINEL[tom]}" style="padding:20px 24px;border-radius:10px;background:${FUNDO_DO_PAINEL[tom]};font-family:${FONTE};font-size:16px;line-height:26px;color:${NEUTROS_DE_SAIDA.texto}">${html}</td></tr></table>`,
    28,
  );

/** Quanto já foi usado, de 0 a 100. A partir de 100 a barra passa para o tom de erro. */
export function barra(pct: number, cor: string): string {
  const cheio = Math.min(100, Math.max(1, Math.round(pct)));
  const tinta = pct >= 100 ? CORES_DO_EMAIL.erro : cor;
  const celula = (largura: number, fundo: string, classe: string) =>
    `<td class="${classe}" width="${largura}%" height="8" bgcolor="${fundo}" style="height:8px;line-height:8px;font-size:1px;background:${fundo}">&nbsp;</td>`;
  const resto = cheio < 100 ? celula(100 - cheio, NEUTROS_DE_SAIDA.linha, "e-trilho") : "";
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:14px 0 4px;border-radius:4px;overflow:hidden"><tr>${celula(cheio, tinta, pct >= 100 ? "e-barra-erro" : "e-barra")}${resto}</tr></table>`;
}

export interface BotaoDoEmail {
  /** Texto cru: é escapado aqui. */
  rotulo: string;
  /** Já pronto para o atributo. O molde do GoTrue passa sintaxe `{{ }}`, que não pode ser escapada. */
  href: string;
  marca: Pick<MarcaDeSaida, "accent" | "accentFg">;
  /** Ação que só vale numa condição ("se não foi você"): contorno, sem cor cheia. */
  secundario?: boolean;
}

export function botao(o: BotaoDoEmail, abaixo = 24): string {
  const fundo = o.secundario ? CORES_DO_EMAIL.superficie : o.marca.accent;
  const frente = o.secundario ? NEUTROS_DE_SAIDA.texto : o.marca.accentFg;
  const borda = o.secundario ? CORES_DO_EMAIL.linhaForte : o.marca.accent;
  // No escuro só o verde do produto tem par conhecido; cor de outra marca fica como veio.
  const classe = o.secundario ? "e-botao-2" : o.marca.accent === ACCENT_DO_PRODUTO ? "e-botao-1" : "e-botao-0";
  return linha(
    `<table role="presentation" class="e-botao" cellpadding="0" cellspacing="0" border="0"><tr><td class="${classe}" align="center" bgcolor="${fundo}" style="border-radius:10px;border:1px solid ${borda};background:${fundo};mso-padding-alt:14px 28px"><a href="${o.href}" style="display:inline-block;padding:14px 28px;font-family:${FONTE};font-size:16px;line-height:22px;font-weight:600;color:${frente};text-decoration:none;border-radius:10px;mso-padding-alt:0">${escapar(o.rotulo)}</a></td></tr></table>`,
    abaixo,
  );
}

// ─── A folha ───────────────────────────────────────────────────────────────

export interface FolhaDoEmail {
  idioma: string;
  /** Vai no `<title>`; o cabeçalho visível é a peça `titulo`. */
  titulo: string;
  /** Texto cru que a caixa de entrada mostra ao lado do assunto. Repete frase do corpo, nunca acrescenta. */
  previa: string;
  /** Nome e logo próprios da marca. Sem nada disso (alarme sem dono), a folha sai sem cabeçalho. */
  marca: Pick<MarcaDeSaida, "nome" | "logoUrl" | "logoDarkUrl"> | null;
  /** Logo do produto, usado quando a marca não traz o seu (`logoDoProduto()`). */
  logo?: LogoDoEmail | null;
  /** Peças, na ordem em que aparecem. */
  corpo: string[];
  /** Frases do rodapé, em texto cru. */
  rodape: string[];
}

function cabecalho(o: FolhaDoEmail): string {
  if (!o.marca) return "";
  const nome = escapar(o.marca.nome);
  const daMarca = o.marca.logoUrl ? { claro: o.marca.logoUrl, escuro: o.marca.logoDarkUrl } : null;
  const logo = daMarca ?? o.logo ?? null;
  if (!logo) {
    return `
      <tr><td class="e-topo" style="padding:48px 24px 40px;font-family:${FONTE};font-size:18px;line-height:24px;font-weight:700;color:${NEUTROS_DE_SAIDA.texto}"><span class="e-texto">${nome}</span></td></tr>`;
  }
  // A dimensão vai no ATRIBUTO: o Outlook descarta `height` de style em imagem.
  // Sem `width` fixo na marca de terceiro, cuja proporção não conhecemos.
  const largura = daMarca ? "" : ' width="142"';
  const img = `<img src="${escapar(logo.claro)}" alt="${nome}"${largura} height="40" style="height:40px;width:auto;max-width:200px;border:0;display:block;font-family:${FONTE};font-size:18px;font-weight:700;color:${NEUTROS_DE_SAIDA.texto}">`;
  const arte = logo.escuro
    ? `<picture><source srcset="${escapar(logo.escuro)}" media="(prefers-color-scheme: dark)">${img}</picture>`
    : img;
  // O PNG do produto tem 4 px de respiro à esquerda: descontar alinha o símbolo com o texto.
  const esquerda = daMarca ? 24 : 20;
  // Sem versão escura do logo, a faixa fica branca também no tema escuro (sem `e-topo`).
  return `
      <tr><td class="${logo.escuro ? "e-topo" : ""}" style="padding:44px 24px 36px ${esquerda}px;background-color:${CORES_DO_EMAIL.superficie};background-image:linear-gradient(${CORES_DO_EMAIL.superficie},${CORES_DO_EMAIL.superficie})">${arte}</td></tr>`;
}

const E = CORES_DO_EMAIL_NO_ESCURO;
const ESTILO = `<style>
  :root{color-scheme:light dark;supported-color-schemes:light dark}
  @media only screen and (max-width:600px){
    .e-titulo{font-size:26px!important;line-height:33px!important}
    .e-botao{width:100%!important}
    .e-botao a{display:block!important}
  }
  @media (prefers-color-scheme:dark){
    .e-fundo{background:${E.fundo}!important}
    .e-topo{background-color:${E.fundo}!important;background-image:none!important}
    .e-texto,.e-link{color:${E.texto}!important}
    .e-suave{color:${E.suave}!important}
    .e-linha{border-color:${E.linha}!important}
    .e-neutro{background:${E.painel}!important}
    .e-aviso{background:${E.avisoFundo}!important}
    .e-erro{background:${E.erroFundo}!important}
    .e-trilho{background:${E.linha}!important}
    .e-barra-erro{background:${E.erro}!important}
    .e-botao-1,.e-barra{background:${ACCENT_NO_ESCURO}!important;border-color:${ACCENT_NO_ESCURO}!important}
    .e-botao-2{background:${E.fundo}!important;border-color:${E.linhaForte}!important}
    .e-botao-2 a{color:${E.texto}!important}
  }
</style>`;

export function montarFolha(o: FolhaDoEmail): string {
  const rodape = o.rodape
    .filter((frase) => frase !== "")
    .map((frase, i) => `<p class="e-suave" style="margin:${i === 0 ? 0 : 8}px 0 0;font-family:${FONTE};font-size:13px;line-height:20px;color:${NEUTROS_DE_SAIDA.suave}">${escapar(frase)}</p>`)
    .join("");

  return `<!doctype html>
<html lang="${o.idioma}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<meta name="format-detection" content="telephone=no,date=no,address=no,email=no">
<title>${escapar(o.titulo)}</title>
<!--[if mso]><style>h1,p,td,a,strong{font-family:'Segoe UI',Arial,sans-serif!important}</style><![endif]-->
${ESTILO}
</head>
<body class="e-fundo" style="margin:0;padding:0;background:${CORES_DO_EMAIL.superficie};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">${escapar(o.previa)}</div>
<table role="presentation" class="e-fundo" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${CORES_DO_EMAIL.superficie}" style="width:100%;table-layout:fixed;background:${CORES_DO_EMAIL.superficie}">
  <tr><td align="center" style="padding:0">
    <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" align="center" style="width:600px;max-width:100%;text-align:left">${cabecalho(o)}
      <tr><td style="padding:${o.marca ? 0 : 48}px 24px 24px">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${o.corpo.join("")}
        </table>
      </td></tr>
      <tr><td style="padding:0 24px 48px">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td class="e-linha" style="border-top:1px solid ${NEUTROS_DE_SAIDA.linha};padding:24px 0 0">${rodape}</td></tr></table>
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
}
