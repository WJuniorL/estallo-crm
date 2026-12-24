/**
 * O e-mail da cobrança do revendedor (spec §7a, §7d) e dos avisos da pessoa: um
 * título, uma frase e, quase sempre, um botão. O visual vem de `./base.ts`. O
 * botão é o link de PAGAMENTO quando há um — pagar em um clique é o que recupera
 * a receita.
 *
 * O `destaque` é o que muda de um aviso para outro, e quem o escolhe é quem sabe
 * a gravidade: a régua da cobrança (`severidade`) ou o próprio evento. Sem ele, a
 * frase sai como texto corrido.
 */
import type { MarcaDeSaida } from "@/lib/branding/saida";
import type { Idioma } from "@/lib/i18n/idiomas";

import { botao, escapar, forte, montarFolha, painel, paragrafo, titulo, type LogoDoEmail } from "./base";

/**
 * - `aviso` / `erro`: a frase traz prazo ou consequência, e vai num painel.
 * - `objeto`: a frase É o item do aviso (o nome do negócio), não uma explicação.
 */
export type DestaqueDoEmail = "aviso" | "erro" | "objeto";

export interface EmailDaCobranca {
  titulo: string;
  corpo: string;
  marca: MarcaDeSaida;
  /** Logo do produto (`logoDoProduto()`), para quando a marca não traz o seu. */
  logo?: LogoDoEmail | null;
  destaque?: DestaqueDoEmail | null;
  /** `secundario`: a ação só vale numa condição ("se não foi você"). */
  botao: { rotulo: string; href: string; secundario?: boolean } | null;
  rodape: string;
  idioma: Idioma;
}

function blocoDoCorpo(o: EmailDaCobranca): string {
  const corpo = escapar(o.corpo);
  if (o.destaque === "objeto") return painel(forte(corpo));
  if (o.destaque) return painel(corpo, o.destaque);
  return paragrafo(corpo, 28);
}

export function buildEmailDaCobranca(o: EmailDaCobranca): { subject: string; html: string; text: string } {
  const html = montarFolha({
    idioma: o.idioma,
    titulo: o.titulo,
    previa: o.corpo,
    marca: o.marca,
    logo: o.logo,
    corpo: [
      titulo(o.titulo),
      blocoDoCorpo(o),
      o.botao ? botao({ ...o.botao, href: escapar(o.botao.href), marca: o.marca }) : "",
    ],
    rodape: [o.rodape, o.marca.nome],
  });
  const text = [o.titulo, "", o.corpo, ...(o.botao ? ["", `${o.botao.rotulo}: ${o.botao.href}`] : []), "", o.rodape].join("\n");
  return { subject: `${o.titulo} — ${o.marca.nome}`, html, text };
}
