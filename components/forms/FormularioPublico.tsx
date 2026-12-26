"use client";
/**
 * O FORMULÁRIO, como o visitante o vê. O mesmo componente está na página pública, dentro do iframe
 * do site do cliente e na prévia do editor, então a prévia nunca mostra algo que não é o real.
 *
 * Rótulo, botão e mensagem são de quem criou o formulário e saem como foram escritos. Só os avisos do
 * sistema passam por `t()`; na página pública, sem conta, eles saem em português.
 */
import { useId, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";

import { useT } from "@/hooks/i18n/useT";
import { CampoDeDinheiro } from "@/components/ui/campo-de-dinheiro";
import { TelefoneInternacional } from "@/components/ui/telefone-internacional";
import {
  ERRO_SEM_CONTATO,
  formatarCnpj,
  formatarCpf,
  lerRespostas,
  type FormularioPublicoDados,
  type TipoDeCampoDoForm,
} from "@/lib/forms/definicao";
import { DEFAULT_APP_NAME } from "@/lib/branding";
import { contraste, luminancia, textoSobre, type FonteDoFormulario } from "@/lib/forms/temas";
import { randomId } from "@/lib/random-id";
import {
  ArrowRight,
  Buildings,
  CalendarBlank,
  CheckCircle,
  EnvelopeSimple,
  IdentificationCard,
  ListNumbers,
  Note,
  TextT,
  User,
} from "@/lib/ui/icons";

import "./formulario-publico.css";

const FONTE: Record<FonteDoFormulario, string> = {
  sistema: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  manrope: "var(--font-manrope), system-ui, sans-serif",
  sora: "var(--font-sora), system-ui, sans-serif",
  serifada: 'Georgia, "Times New Roman", serif',
};
const SOMBRA = {
  nenhuma: "none",
  leve: "0 1px 3px rgb(0 0 0 / 0.12)",
  media: "0 8px 24px rgb(0 0 0 / 0.12)",
  forte: "0 20px 48px rgb(0 0 0 / 0.28)",
} as const;

const ICONE: Partial<Record<TipoDeCampoDoForm, ReactNode>> = {
  text: <TextT size={18} aria-hidden />,
  textarea: <Note size={18} aria-hidden />,
  email: <EnvelopeSimple size={18} aria-hidden />,
  cpf: <IdentificationCard size={18} aria-hidden />,
  cnpj: <IdentificationCard size={18} aria-hidden />,
  birthdate: <CalendarBlank size={18} aria-hidden />,
  number: <ListNumbers size={18} aria-hidden />,
  select: <ListNumbers size={18} aria-hidden />,
  company: <Buildings size={18} aria-hidden />,
};

export function variaveisDoEstilo(estilo: FormularioPublicoDados["estilo"]): CSSProperties {
  const { cores } = estilo;
  return {
    "--fp-botao": cores.botao,
    "--fp-sobre-botao": textoSobre(cores.botao),
    "--fp-fundo": cores.fundo,
    "--fp-texto": cores.texto,
    "--fp-rotulos": cores.rotulos,
    "--fp-bordas": cores.bordas,
    "--fp-destaque": cores.destaque,
    "--fp-sobre-destaque": textoSobre(cores.destaque),
    // O vermelho do erro acompanha o fundo que a pessoa escolheu, senão some no escuro.
    "--fp-erro": contraste("#b91c1c", cores.fundo) >= 4.5 ? "#b91c1c" : "#fca5a5",
    "--fp-esquema": luminancia(cores.fundo) < 0.2 ? "dark" : "light",
    "--fp-raio": `${estilo.raio}px`,
    "--fp-largura": `${estilo.largura}px`,
    "--fp-fonte": FONTE[estilo.fonte],
    "--fp-fonte-titulo": FONTE[estilo.fonte_titulo],
    "--fp-tamanho-titulo": `${estilo.tamanho_titulo}px`,
    "--fp-sombra": SOMBRA[estilo.sombra],
  } as CSSProperties;
}

export interface ResultadoDoEnvio {
  ok: boolean;
  mensagem?: string;
  campos?: Record<string, string>;
}

export function FormularioPublico({
  dados,
  onEnviar,
  onEnviado,
  valoresDoLink,
  destinoDoSucesso,
}: {
  dados: FormularioPublicoDados;
  /** Sem ele é prévia: o botão existe, mas nada sai. */
  onEnviar?: (envio: { envio_id: string; respostas: Record<string, unknown>; site: string }) => Promise<ResultadoDoEnvio>;
  onEnviado?: () => void;
  /** `?chave=valor` do link: preenche os campos ocultos. */
  valoresDoLink?: Record<string, string>;
  /** Botão "Continuar" do sucesso, para quando o navegador bloqueia a aba nova. */
  destinoDoSucesso?: string | null;
}) {
  const t = useT();
  const base = useId();
  const [valores, setValores] = useState<Record<string, unknown>>({});
  const [erros, setErros] = useState<Record<string, string>>({});
  const [aviso, setAviso] = useState<{ texto: string } | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState(false);
  // Um id por abertura: o clique duplo e a nova tentativa depois de uma queda não duplicam o lead.
  const envioId = useRef<string | null>(null);
  const raiz = useRef<HTMLFormElement>(null);
  const isca = useRef<HTMLInputElement>(null);
  const { textos, estilo, campos } = dados;

  const mudar = (key: string, valor: unknown) => {
    setValores((v) => ({ ...v, [key]: valor }));
    setErros(({ [key]: _saiu, ...resto }) => resto);
    setAviso(null);
  };

  function mostrarErros(novos: Record<string, string>) {
    setErros(novos);
    const primeiro = campos.find((c) => novos[c.key]);
    if (!primeiro) return;
    const alvo = raiz.current?.querySelector<HTMLElement>(`[data-campo="${primeiro.key}"] :is(input, textarea, select)`);
    alvo?.focus();
  }

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!onEnviar || enviando) return;
    const respostas: Record<string, unknown> = { ...valores };
    for (const c of campos) {
      if (c.type === "hidden") respostas[c.key] = valoresDoLink?.[c.key] ?? c.valor;
    }
    const lidas = lerRespostas(campos, respostas);
    if (Object.keys(lidas.erros).length) {
      setAviso({ texto: "Confira os campos marcados." });
      mostrarErros(lidas.erros);
      return;
    }
    if (!campos.some((c) => (c.type === "phone" || c.type === "email") && lidas.valores[c.key] !== undefined)) {
      setAviso({ texto: ERRO_SEM_CONTATO });
      return;
    }
    setAviso(null);
    setEnviando(true);
    envioId.current ??= randomId();
    const r = await onEnviar({ envio_id: envioId.current, respostas, site: isca.current?.value ?? "" });
    setEnviando(false);
    if (r.ok) {
      setEnviado(true);
      onEnviado?.();
      return;
    }
    setAviso({ texto: r.mensagem ?? "Não foi possível enviar agora. Tente de novo em instantes." });
    if (r.campos) mostrarErros(r.campos);
  }

  const topo = (
    <div className="fp-cabecalho">
      {/* eslint-disable-next-line @next/next/no-img-element -- imagem do Storage do cliente, tamanho livre */}
      {dados.logo_url && <img className="fp-logo" src={dados.logo_url} alt="" />}
      {textos.titulo && <h1 className="fp-titulo">{textos.titulo}</h1>}
      {textos.subtitulo && !enviado && <p className="fp-subtitulo">{textos.subtitulo}</p>}
    </div>
  );
  const rodape = estilo.creditos && <p className="fp-creditos">{t("Feito com {marca}").replace("{marca}", DEFAULT_APP_NAME)}</p>;

  if (enviado) {
    return (
      <div className="fp" style={variaveisDoEstilo(estilo)}>
        {topo}
        <div className="fp-sucesso" role="status">
          <CheckCircle size={44} weight="fill" aria-hidden />
          <p>{dados.mensagem}</p>
          {destinoDoSucesso && (
            <a className="fp-botao" style={{ marginTop: 4 }} href={destinoDoSucesso} target="_blank" rel="noopener noreferrer">
              {t("Continuar")}
            </a>
          )}
        </div>
        {rodape}
      </div>
    );
  }

  return (
    <form ref={raiz} className="fp" style={variaveisDoEstilo(estilo)} onSubmit={enviar} noValidate>
      {topo}
      <div className="fp-campos fp-caixa">
        {campos.map((campo) => {
          if (campo.type === "hidden") return null;
          const id = `${base}-${campo.key}`;
          const erro = erros[campo.key];
          const texto = typeof valores[campo.key] === "string" ? (valores[campo.key] as string) : "";
          const comum = {
            id,
            "aria-invalid": erro ? (true as const) : undefined,
            "aria-describedby": erro ? `${id}-erro` : undefined,
            "aria-required": campo.required || undefined,
          };
          const entrada = {
            ...comum,
            value: texto,
            placeholder: campo.placeholder || undefined,
            onChange: (e: { target: { value: string } }) => mudar(campo.key, e.target.value),
          };
          const marca = campo.required && (
            <span className="fp-obrigatorio" aria-hidden>
              {" "}*
            </span>
          );
          const linhaDeErro = erro && (
            <p id={`${id}-erro`} className="fp-erro">
              {t(erros[campo.key] ?? "")}
            </p>
          );

          if (campo.type === "checkbox") {
            return (
              <div key={campo.key} className="fp-campo" data-campo={campo.key}>
                <label className="fp-opcao">
                  <input {...comum} type="checkbox" checked={valores[campo.key] === true} onChange={(e) => mudar(campo.key, e.target.checked)} />
                  <span>
                    {campo.label}
                    {marca}
                  </span>
                </label>
                {linhaDeErro}
              </div>
            );
          }

          if (campo.type === "radio" || campo.type === "nps") {
            const opcoes = campo.type === "nps" ? Array.from({ length: 11 }, (_, n) => String(n)) : campo.options;
            return (
              <fieldset key={campo.key} className="fp-campo" data-campo={campo.key} aria-describedby={comum["aria-describedby"]}>
                <legend className="fp-rotulo">
                  {campo.label}
                  {marca}
                </legend>
                <div className={campo.type === "nps" ? "fp-nps" : undefined}>
                  {opcoes.map((opcao) => (
                    <label key={opcao} className={campo.type === "nps" ? undefined : "fp-opcao"}>
                      <input
                        type="radio"
                        name={id}
                        value={opcao}
                        checked={texto === opcao}
                        aria-invalid={comum["aria-invalid"]}
                        onChange={() => mudar(campo.key, opcao)}
                      />
                      <span>{opcao}</span>
                    </label>
                  ))}
                </div>
                {linhaDeErro}
              </fieldset>
            );
          }

          let controle: ReactNode;
          switch (campo.type) {
            case "textarea":
              controle = <textarea {...entrada} rows={4} maxLength={2000} />;
              break;
            case "phone":
              controle = <TelefoneInternacional id={id} erroId={comum["aria-describedby"]} value={texto} onChange={(v) => mudar(campo.key, v)} />;
              break;
            case "currency":
              controle = <CampoDeDinheiro {...entrada} />;
              break;
            case "select":
              controle = (
                <select {...comum} value={texto} onChange={(e) => mudar(campo.key, e.target.value)}>
                  <option value="">{campo.placeholder || t("Selecione...")}</option>
                  {campo.options.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              );
              break;
            case "email":
              controle = <input {...entrada} type="email" inputMode="email" autoComplete="email" maxLength={254} />;
              break;
            case "cpf":
              controle = <input {...entrada} inputMode="numeric" onChange={(e) => mudar(campo.key, formatarCpf(e.target.value))} />;
              break;
            case "cnpj":
              controle = <input {...entrada} onChange={(e) => mudar(campo.key, formatarCnpj(e.target.value))} />;
              break;
            case "birthdate":
              controle = <input {...entrada} type="date" min="1900-01-01" autoComplete="bday" />;
              break;
            case "number":
              controle = <input {...entrada} inputMode="decimal" maxLength={20} />;
              break;
            case "company":
              controle = <input {...entrada} autoComplete="organization" maxLength={500} />;
              break;
            default:
              controle = <input {...entrada} type="text" maxLength={500} />;
          }
          const icone = estilo.icones ? (campo.key === "nome" ? <User size={18} aria-hidden /> : ICONE[campo.type]) : null;
          return (
            <div key={campo.key} className="fp-campo" data-campo={campo.key}>
              <label className="fp-rotulo" htmlFor={id}>
                {campo.label}
                {marca}
              </label>
              {icone ? (
                <div className="fp-com-icone">
                  {icone}
                  {controle}
                </div>
              ) : (
                controle
              )}
              {linhaDeErro}
            </div>
          );
        })}
      </div>

      {/* Isca: fora da tela e fora do teclado. Pessoa não preenche, robô sim. */}
      <div className="fp-isca" aria-hidden="true">
        <label>
          {t("Não preencha")}
          <input ref={isca} type="text" name="site" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      <div aria-live="polite">{aviso && <p className="fp-erro" style={{ marginTop: 16 }}>{t(aviso.texto)}</p>}</div>
      <button
        type="submit"
        className="fp-botao"
        data-contorno={estilo.botao === "contorno" || undefined}
        data-largo={estilo.botao_largo || undefined}
        aria-disabled={enviando || undefined}
      >
        {enviando ? t("Enviando...") : textos.botao}
        {estilo.seta && !enviando && <ArrowRight size={18} aria-hidden />}
      </button>
      {rodape}
    </form>
  );
}
