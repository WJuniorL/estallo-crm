import type { ReactNode } from "react";

import { EMAIL_DE_SUPORTE, LINK_DE_SUPORTE, linkDoWhatsappDaEquipe } from "@/lib/branding";
import { tagDeIdioma } from "@/lib/i18n/datas";
import { traduzir } from "@/lib/i18n/dicionario";
import type { Idioma } from "@/lib/i18n/idiomas";

/** Data da versão em vigor dos dois documentos. Mude junto com o texto. */
const ATUALIZADO_EM = "2026-12-24";

export const CLASSE_DO_LINK = "break-words underline underline-offset-2";

export interface SecaoLegal {
  id: string;
  titulo: string;
  corpo: ReactNode;
}

/** Título, data, índice e seções numeradas: a forma dos Termos e da Privacidade. */
export function DocumentoLegal({
  titulo,
  resumo,
  secoes,
  idioma,
}: {
  titulo: string;
  resumo: string;
  secoes: readonly SecaoLegal[];
  idioma: Idioma;
}) {
  const data = new Intl.DateTimeFormat(tagDeIdioma(idioma), {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(new Date(ATUALIZADO_EM));

  return (
    <>
      <header className="space-y-2">
        <h1 className="es-page-title">{titulo}</h1>
        <p className="text-muted-foreground">{resumo}</p>
        <p className="text-sm text-muted-foreground">
          {traduzir("Última atualização: {data}", idioma).replace("{data}", data)}
        </p>
      </header>

      <nav aria-labelledby="indice" className="rounded-md border bg-muted/40 p-4">
        <p id="indice" className="font-semibold">
          {traduzir("Nesta página", idioma)}
        </p>
        <ol className="mt-2 text-sm sm:columns-2">
          {secoes.map((s, i) => (
            <li key={s.id} className="break-inside-avoid">
              <a className="block py-1.5 underline-offset-2 hover:underline" href={`#${s.id}`}>
                {i + 1}. {s.titulo}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      {secoes.map((s, i) => (
        <section key={s.id} id={s.id} className="scroll-mt-6 space-y-3">
          <h2 className="font-display text-lg font-semibold">{`${i + 1}. ${s.titulo}`}</h2>
          {s.corpo}
        </section>
      ))}
    </>
  );
}

export function Lista({ children }: { children: ReactNode }) {
  return <ul className="list-disc space-y-2 pl-5">{children}</ul>;
}

/** Os canais da Estallo, iguais nos dois documentos. */
export function ContatoDaEstallo({ sistema, idioma }: { sistema: string; idioma: Idioma }) {
  const t = (texto: string) => traduzir(texto, idioma);
  const mensagem = t(
    "Olá! Tenho uma dúvida sobre os termos ou a privacidade do {sistema}.",
  ).replace("{sistema}", sistema);
  return (
    <Lista>
      <li>
        {t("E-mail de suporte:")}{" "}
        <a className={CLASSE_DO_LINK} href={LINK_DE_SUPORTE}>
          {EMAIL_DE_SUPORTE}
        </a>
      </li>
      <li>
        <a
          className={CLASSE_DO_LINK}
          href={linkDoWhatsappDaEquipe(mensagem)}
          target="_blank"
          rel="noreferrer"
        >
          {t("Falar pelo WhatsApp")}
        </a>
      </li>
    </Lista>
  );
}
