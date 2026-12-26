"use client";

import { useEffect, useRef, useState } from "react";

import { FormularioPublico, variaveisDoEstilo, type ResultadoDoEnvio } from "@/components/forms/FormularioPublico";
import { PARAMETROS_DE_RASTREIO, type FormularioPublicoDados } from "@/lib/forms/definicao";

/**
 * A conversa com o site do cliente (`public/embed/formulario.js`). Só estado do formulário, nunca o
 * que a pessoa escreveu: a mensagem vai para `*`, porque o site é qualquer um.
 */
function avisarSite(mensagem: Record<string, unknown>) {
  if (window.parent !== window) window.parent.postMessage({ origem: "estallo-formulario", ...mensagem }, "*");
}

export function PaginaDoFormulario({
  dados,
  rastrearWhatsapp,
  query,
}: {
  dados: FormularioPublicoDados;
  rastrearWhatsapp: boolean;
  query: Record<string, string>;
}) {
  const embutido = query.embed === "1" || query.embed === "whatsapp";
  const viaWhatsapp = query.embed === "whatsapp";
  const caixa = useRef<HTMLDivElement>(null);
  const [valoresDoSite, setValoresDoSite] = useState<Record<string, string>>({});
  const redirecionar = viaWhatsapp ? null : dados.redirecionar_para;

  useEffect(() => {
    if (!embutido) return;
    const ouvir = (e: MessageEvent) => {
      if (e.source !== window.parent || e.data?.origem !== "estallo-site" || typeof e.data.valores !== "object") return;
      setValoresDoSite(
        Object.fromEntries(
          Object.entries((e.data.valores ?? {}) as Record<string, unknown>).filter(
            (par): par is [string, string] => typeof par[1] === "string",
          ),
        ),
      );
    };
    window.addEventListener("message", ouvir);
    avisarSite({
      tipo: "pronto",
      whatsapp: rastrearWhatsapp,
      ocultos: dados.campos.filter((c) => c.type === "hidden").map((c) => c.key),
    });
    const medir = new ResizeObserver(() => {
      if (caixa.current) avisarSite({ tipo: "altura", altura: Math.ceil(caixa.current.getBoundingClientRect().height) });
    });
    if (caixa.current) medir.observe(caixa.current);
    return () => {
      window.removeEventListener("message", ouvir);
      medir.disconnect();
    };
  }, [dados.campos, embutido, rastrearWhatsapp]);

  async function enviar(envio: { envio_id: string; respostas: Record<string, unknown>; site: string }): Promise<ResultadoDoEnvio> {
    try {
      const resposta = await fetch(`/api/v1/public/forms/${dados.token}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...envio,
          pagina: embutido ? query.pagina : window.location.href,
          utm: Object.fromEntries(PARAMETROS_DE_RASTREIO.flatMap((n) => (query[n] ? [[n, query[n].slice(0, 300)]] : []))),
        }),
      });
      if (resposta.ok) return { ok: true };
      const { error } = (await resposta.json()) as { error?: { message?: string; details?: { campos?: Record<string, string> } } };
      return { ok: false, mensagem: error?.message, campos: error?.details?.campos };
    } catch {
      return { ok: false, mensagem: "Sem conexão com a internet. Suas respostas continuam aqui; tente de novo." };
    }
  }

  function aoEnviar() {
    avisarSite({ tipo: "enviado" });
    if (!redirecionar) return;
    // Sem `noopener` aqui para o navegador não devolver sempre `null`; o vínculo é cortado em seguida.
    const aba = window.open(redirecionar, "_blank");
    if (aba) aba.opener = null;
  }

  return (
    <main
      style={embutido ? undefined : { ...variaveisDoEstilo(dados.estilo), background: "color-mix(in srgb, var(--fp-fundo) 94%, var(--fp-texto))" }}
      className={embutido ? undefined : "flex min-h-dvh flex-col items-center px-4 py-8 sm:py-14"}
    >
      {embutido && (
        // O fundo é do site do cliente: o do CRM pintaria uma moldura em volta do cartão.
        <style>{"html,body{background:transparent!important;color-scheme:normal!important;min-height:0!important}"}</style>
      )}
      <div ref={caixa} className={embutido ? "px-1 pt-1 pb-6" : "w-full"}>
        <FormularioPublico
          dados={dados}
          onEnviar={enviar}
          onEnviado={aoEnviar}
          valoresDoLink={{ ...query, ...valoresDoSite }}
          destinoDoSucesso={redirecionar}
        />
      </div>
    </main>
  );
}
