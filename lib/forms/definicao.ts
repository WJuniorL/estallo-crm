/**
 * O CONTRATO DO FORMULÁRIO: campos, destino, aparência e pós-envio, mais a validação das respostas.
 *
 * Um arquivo só, lido pelo editor, pela API e pela página pública: a regra que marca o campo em
 * vermelho na tela é a mesma que recusa no servidor. Puro (sem banco, sem Node).
 *
 * Mora em `webhook_sources` com `kind = 'form'`: `form_fields` guarda os campos (com `key` e
 * `label`, que `lib/automation/dados-do-formulario.ts` lê) e `form_config` guarda o resto.
 */
import { z } from "zod";

import { chaveDoRotulo } from "@/lib/campos/definicao";
import { isValidCpf } from "@/lib/legal/perfil-do-pais";
import { telefoneValido } from "@/lib/telefone/internacional";
import {
  normalizarMoedaBRLDeFormulario,
  normalizarNumeroDeFormulario,
} from "@/lib/webhooks/formulario";

import { TEMAS_DO_FORMULARIO, TEMA_PADRAO } from "./temas";

export const TIPOS_DE_CAMPO = [
  "text", "textarea", "email", "phone", "cpf", "cnpj", "birthdate", "number",
  "currency", "select", "radio", "checkbox", "company", "nps", "hidden",
] as const;
export type TipoDeCampoDoForm = (typeof TIPOS_DE_CAMPO)[number];

export const DESTINOS = [
  "nome", "email", "telefone", "cpf", "nascimento", "campo_contato", "campo_lead", "historico",
] as const;
export type DestinoDoCampo = (typeof DESTINOS)[number];

const LIVRES: DestinoDoCampo[] = ["campo_contato", "campo_lead", "historico"];

/** Rótulo, exemplo e destinos de cada tipo. O primeiro destino é o que o campo recebe ao nascer. */
export const INFO_DO_TIPO: Record<
  TipoDeCampoDoForm,
  { nome: string; rotulo: string; exemplo: string; destinos: DestinoDoCampo[] }
> = {
  text: { nome: "Texto", rotulo: "Nova pergunta", exemplo: "", destinos: ["historico", "nome", "campo_contato", "campo_lead"] },
  textarea: { nome: "Texto longo", rotulo: "Mensagem", exemplo: "", destinos: ["historico", "campo_contato", "campo_lead"] },
  email: { nome: "E-mail", rotulo: "E-mail", exemplo: "seu@email.com", destinos: ["email", ...LIVRES] },
  phone: { nome: "Telefone", rotulo: "Telefone / WhatsApp", exemplo: "(00) 00000-0000", destinos: ["telefone", ...LIVRES] },
  // CPF só entra cifrado no contato; em campo personalizado ficaria em claro.
  cpf: { nome: "CPF", rotulo: "CPF", exemplo: "000.000.000-00", destinos: ["cpf", "historico"] },
  cnpj: { nome: "CNPJ", rotulo: "CNPJ", exemplo: "00.000.000/0000-00", destinos: ["historico", "campo_contato", "campo_lead"] },
  birthdate: { nome: "Nascimento", rotulo: "Data de nascimento", exemplo: "", destinos: ["nascimento", ...LIVRES] },
  number: { nome: "Número", rotulo: "Quantidade", exemplo: "0", destinos: ["historico", "campo_contato", "campo_lead"] },
  currency: { nome: "Moeda", rotulo: "Valor", exemplo: "R$ 0,00", destinos: ["historico", "campo_contato", "campo_lead"] },
  select: { nome: "Lista", rotulo: "Escolha uma opção", exemplo: "Selecione...", destinos: ["historico", "campo_contato", "campo_lead"] },
  radio: { nome: "Opções", rotulo: "Escolha uma opção", exemplo: "", destinos: ["historico", "campo_contato", "campo_lead"] },
  checkbox: { nome: "Checkbox", rotulo: "Aceito receber contato", exemplo: "", destinos: ["historico", "campo_contato", "campo_lead"] },
  company: { nome: "Empresa", rotulo: "Empresa", exemplo: "Nome da empresa", destinos: ["historico", "campo_contato", "campo_lead"] },
  nps: { nome: "NPS", rotulo: "De 0 a 10, quanto você nos recomendaria?", exemplo: "", destinos: ["historico", "campo_contato", "campo_lead"] },
  hidden: { nome: "Oculto", rotulo: "Origem", exemplo: "", destinos: ["historico", "campo_contato", "campo_lead"] },
};

export const NOME_DO_DESTINO: Record<DestinoDoCampo, string> = {
  nome: "Nome do contato",
  email: "E-mail do contato",
  telefone: "Telefone do contato",
  cpf: "CPF do contato",
  nascimento: "Nascimento do contato",
  campo_contato: "Campo personalizado do contato",
  campo_lead: "Campo personalizado do lead",
  historico: "Só no histórico de envios",
};

export const TEM_OPCOES: ReadonlySet<TipoDeCampoDoForm> = new Set(["select", "radio"]);

export const MAX_CAMPOS_DO_FORM = 40;

/** Chaves que o recebimento e o motor de automações usam para outra coisa. */
const CHAVE_RESERVADA = /^(external_id|utm_.*|submission_status|ai_service_consent.*)$/;

export const campoDoFormSchema = z
  .object({
    key: z.string().min(1).max(40).regex(/^[a-z][a-z0-9_]*$/).refine((k) => !CHAVE_RESERVADA.test(k)),
    label: z.string().trim().min(1, "Escreva o texto do campo.").max(120, "Use até 120 caracteres."),
    type: z.enum(TIPOS_DE_CAMPO),
    placeholder: z.string().max(120, "Use até 120 caracteres.").default(""),
    required: z.boolean().default(false),
    destino: z.enum(DESTINOS),
    /** Chave do campo personalizado, quando o destino é um deles. */
    campo: z.string().max(80).nullable().default(null),
    options: z
      .array(z.string().trim().min(1, "Escreva o texto da opção.").max(100, "Use até 100 caracteres."))
      .max(50, "Use até 50 opções.")
      .default([]),
    /** Só no campo oculto: o valor enviado quando o link não traz outro. */
    valor: z.string().max(500, "Use até 500 caracteres.").default(""),
  })
  .strict();
export type CampoDoForm = z.infer<typeof campoDoFormSchema>;

const normal = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

const DESTINO_UNICO: ReadonlySet<DestinoDoCampo> = new Set(["nome", "email", "telefone", "cpf", "nascimento"]);

export const camposDoFormSchema = z
  .array(campoDoFormSchema)
  .min(1, "Adicione pelo menos um campo.")
  .max(MAX_CAMPOS_DO_FORM, "O formulário pode ter até 40 campos.")
  .superRefine((campos, ctx) => {
    const erro = (path: (string | number)[], message: string) => ctx.addIssue({ code: "custom", path, message });
    const rotulos = new Set<string>();
    const chaves = new Set<string>();
    const destinos = new Set<string>();
    campos.forEach((campo, i) => {
      const rotulo = normal(campo.label);
      if (rotulo && rotulos.has(rotulo)) {
        erro([i, "label"], "Já existe outro campo com este rótulo. Escolha um nome diferente.");
      }
      rotulos.add(rotulo);
      if (chaves.has(campo.key)) erro([i, "key"], "Já existe outro campo com este rótulo. Escolha um nome diferente.");
      chaves.add(campo.key);

      if (!INFO_DO_TIPO[campo.type].destinos.includes(campo.destino)) {
        erro([i, "destino"], "Este tipo de campo não pode ser salvo nesse destino.");
      }
      if (campo.destino === "campo_contato" || campo.destino === "campo_lead") {
        if (!campo.campo) erro([i, "campo"], "Selecione o campo personalizado.");
      }
      const alvo =
        campo.destino === "campo_contato" || campo.destino === "campo_lead"
          ? campo.campo && `${campo.destino}:${campo.campo}`
          : DESTINO_UNICO.has(campo.destino)
            ? campo.destino
            : null;
      if (alvo) {
        if (destinos.has(alvo)) erro([i, "destino"], "Outro campo já é salvo nesse destino. Escolha um destino diferente.");
        destinos.add(alvo);
      }
      if (TEM_OPCOES.has(campo.type)) {
        if (campo.options.length === 0) erro([i, "options"], "Adicione pelo menos uma opção.");
        if (new Set(campo.options.map(normal)).size !== campo.options.length) {
          erro([i, "options"], "Há opções repetidas. Deixe só uma de cada.");
        }
      }
    });
    if (campos.length > 0 && !destinos.has("telefone") && !destinos.has("email")) {
      erro([], "O formulário precisa de um campo de telefone ou de e-mail do contato. Sem isso não dá para saber quem respondeu.");
    }
  });

const cor = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use uma cor no formato #435f00.");
const FONTES = ["sistema", "manrope", "sora", "serifada"] as const;

/**
 * A chave definitiva dos campos novos, tirada do rótulo na hora de gravar. A de um campo já gravado não
 * muda: é por ela que o histórico, as automações e o `?chave=` do campo oculto o encontram.
 */
export function comChavesFinais(campos: readonly CampoDoForm[], gravadas: ReadonlySet<string>): CampoDoForm[] {
  const ocupadas = new Set(campos.filter((c) => gravadas.has(c.key)).map((c) => c.key));
  return campos.map((campo) => {
    if (gravadas.has(campo.key)) return campo;
    let key = chaveDoRotulo(campo.label, ocupadas);
    if (CHAVE_RESERVADA.test(key)) key = chaveDoRotulo(`campo ${campo.label}`, ocupadas);
    ocupadas.add(key);
    return { ...campo, key };
  });
}

/** URL que só vale em http(s); `javascript:` e afins ficam de fora. */
const urlHttp = z
  .string()
  .trim()
  .max(2000, "O endereço é longo demais.")
  .refine((v) => {
    try {
      return ["http:", "https:"].includes(new URL(v).protocol);
    } catch {
      return false;
    }
  }, "Escreva o endereço completo, começando com https://.");

export const estiloDoFormSchema = z
  .object({
    /** Só diz qual cartão fica marcado. Tema aposentado continua valendo: recusar jogaria fora a configuração inteira. */
    tema: z.string().max(40),
    logo: z.string().max(200).nullable().default(null),
    cores: z.object({ botao: cor, fundo: cor, texto: cor, rotulos: cor, bordas: cor, destaque: cor }).strict(),
    raio: z.number().int().min(0).max(24),
    largura: z.number().int().min(320).max(800),
    fonte: z.enum(FONTES),
    fonte_titulo: z.enum(FONTES),
    tamanho_titulo: z.number().int().min(16).max(40),
    sombra: z.enum(["nenhuma", "leve", "media", "forte"]),
    botao: z.enum(["preenchido", "contorno"]),
    botao_largo: z.boolean(),
    seta: z.boolean(),
    icones: z.boolean(),
    creditos: z.boolean(),
  })
  .strict();
export type EstiloDoForm = z.infer<typeof estiloDoFormSchema>;

export const configDoFormSchema = z
  .object({
    responsavel_id: z.string().uuid().nullable().default(null),
    etiquetas: z.array(z.string().trim().min(1).max(60)).max(20, "Use até 20 tags.").default([]),
    /** O que fazer quando a mesma pessoa envia de novo e já tem um lead aberto no funil. */
    reenvio: z.enum(["novo", "atualizar"]).default("novo"),
    textos: z
      .object({
        titulo: z.string().trim().max(120, "Use até 120 caracteres."),
        subtitulo: z.string().trim().max(400, "Use até 400 caracteres."),
        botao: z.string().trim().min(1, "Escreva o texto do botão.").max(60, "Use até 60 caracteres."),
      })
      .strict(),
    estilo: estiloDoFormSchema,
    apos: z
      .object({
        rastrear_whatsapp: z.boolean(),
        mensagem: z.string().trim().min(1, "Escreva a mensagem de sucesso.").max(400, "Use até 400 caracteres."),
        redirecionar_para: urlHttp.nullable(),
        webhook_url: urlHttp.nullable(),
      })
      .strict(),
  })
  .strict();
export type ConfigDoForm = z.infer<typeof configDoFormSchema>;

export const formularioSchema = z
  .object({
    name: z.string().trim().min(1, "Dê um nome para o formulário.").max(120, "Use até 120 caracteres."),
    is_active: z.boolean().default(true),
    pipeline_id: z.string().uuid().nullable(),
    stage_id: z.string().uuid().nullable(),
    fields: camposDoFormSchema,
    config: configDoFormSchema,
  })
  .strict()
  .superRefine((f, ctx) => {
    if (f.pipeline_id && !f.stage_id) {
      ctx.addIssue({ code: "custom", path: ["stage_id"], message: "Escolha a etapa em que o lead entra." });
    }
    if (!f.pipeline_id && f.stage_id) {
      ctx.addIssue({ code: "custom", path: ["pipeline_id"], message: "Escolha o funil desta etapa." });
    }
    if (!f.pipeline_id) {
      f.fields.forEach((campo, i) => {
        if (campo.destino !== "campo_lead") return;
        ctx.addIssue({
          code: "custom",
          path: ["fields", i, "destino"],
          message: "Este campo é salvo no lead, mas o formulário está sem funil. Escolha um funil ou outro destino.",
        });
      });
    }
  });
export type FormularioInput = z.infer<typeof formularioSchema>;

/** O formulário como a API devolve ao editor e à lista. */
export interface Formulario extends FormularioInput {
  id: string;
  token: string;
  logo_url: string | null;
  created_at: string;
  updated_at: string;
  envios: number;
  oportunidades: number;
  campanha_top: string | null;
}

/** O que a página pública recebe: nada de destino, responsável, etiqueta ou webhook. */
export interface FormularioPublicoDados {
  token: string;
  campos: Array<Pick<CampoDoForm, "key" | "label" | "type" | "placeholder" | "required" | "options" | "valor">>;
  textos: ConfigDoForm["textos"];
  estilo: Omit<EstiloDoForm, "logo">;
  logo_url: string | null;
  mensagem: string;
  redirecionar_para: string | null;
}

export function paraPublico(
  f: { token: string; fields: CampoDoForm[]; config: ConfigDoForm },
  logoUrl: string | null,
): FormularioPublicoDados {
  const { logo: _logo, ...estilo } = f.config.estilo;
  return {
    token: f.token,
    campos: f.fields.map(({ key, label, type, placeholder, required, options, valor }) => ({
      key, label, type, placeholder, required, options, valor,
    })),
    textos: f.config.textos,
    estilo,
    logo_url: logoUrl,
    mensagem: f.config.apos.mensagem,
    redirecionar_para: f.config.apos.redirecionar_para,
  };
}

export function estiloDoTema(id: string, atual?: EstiloDoForm): EstiloDoForm {
  const tema = TEMAS_DO_FORMULARIO.find((t) => t.id === id) ?? TEMA_PADRAO;
  return {
    logo: null, largura: 480, tamanho_titulo: 22, botao: "preenchido",
    botao_largo: true, seta: false, icones: false, creditos: true,
    ...atual,
    tema: tema.id,
    cores: { ...tema.cores },
    fonte: tema.fonte,
    fonte_titulo: tema.fonte_titulo,
    sombra: tema.sombra,
    raio: tema.raio,
  };
}

/** Um campo do tipo, com rótulo e destino que ainda não estão em uso. */
export function campoNovo(type: TipoDeCampoDoForm, atuais: readonly CampoDoForm[] = []): CampoDoForm {
  const info = INFO_DO_TIPO[type];
  const rotulos = new Set(atuais.map((c) => normal(c.label)));
  let label = info.rotulo;
  for (let n = 2; rotulos.has(normal(label)); n++) label = `${info.rotulo} ${n}`;
  return {
    key: chaveDoRotulo(label, new Set(atuais.map((c) => c.key))),
    label,
    type,
    placeholder: info.exemplo,
    required: false,
    destino: atuais.some((c) => c.destino === info.destinos[0] && DESTINO_UNICO.has(c.destino)) ? "historico" : info.destinos[0]!,
    campo: null,
    options: TEM_OPCOES.has(type) ? ["Opção 1", "Opção 2"] : [],
    valor: "",
  };
}

export function formularioNovo(): FormularioInput {
  const campo = (key: string, type: TipoDeCampoDoForm, extra: Partial<CampoDoForm>): CampoDoForm => ({
    ...campoNovo(type),
    key,
    required: true,
    ...extra,
  });
  return {
    name: "",
    is_active: true,
    pipeline_id: null,
    stage_id: null,
    fields: [
      campo("nome", "text", { label: "Nome", placeholder: "Seu nome", destino: "nome" }),
      campo("email", "email", {}),
      campo("telefone", "phone", {}),
    ],
    config: {
      responsavel_id: null,
      etiquetas: [],
      reenvio: "novo",
      textos: { titulo: "Fale com a gente", subtitulo: "", botao: "Enviar" },
      estilo: estiloDoTema(TEMA_PADRAO.id),
      apos: {
        rastrear_whatsapp: false,
        mensagem: "Recebemos seus dados. Em breve entraremos em contato!",
        redirecionar_para: null,
        webhook_url: null,
      },
    },
  };
}

// ─── As respostas ────────────────────────────────────────────────────────────

/** CNPJ numérico e alfanumérico (válido desde julho de 2026): o caractere vale o código ASCII menos 48. */
export function cnpjValido(bruto: string): boolean {
  const s = bruto.replace(/[.\-/\s]/g, "").toUpperCase();
  if (!/^[0-9A-Z]{12}\d{2}$/.test(s) || /^(.)\1{13}$/.test(s)) return false;
  const digito = (ate: number) => {
    let soma = 0;
    for (let i = ate - 1, peso = 2; i >= 0; i--, peso = peso === 9 ? 2 : peso + 1) {
      soma += (s.charCodeAt(i) - 48) * peso;
    }
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  };
  return digito(12) === Number(s[12]) && digito(13) === Number(s[13]);
}

export const formatarCpf = (v: string): string =>
  v.replace(/\D/g, "").slice(0, 11)
    .replace(/^(\d{3})(\d)/, "$1.$2")
    .replace(/^(\d{3}\.\d{3})(\d)/, "$1.$2")
    .replace(/^(\d{3}\.\d{3}\.\d{3})(\d)/, "$1-$2");

export const formatarCnpj = (v: string): string =>
  v.replace(/[^0-9a-z]/gi, "").toUpperCase().slice(0, 14)
    .replace(/^(.{2})(.)/, "$1.$2")
    .replace(/^(.{2}\..{3})(.)/, "$1.$2")
    .replace(/^(.{2}\..{3}\..{3})(.)/, "$1/$2")
    .replace(/^(.{2}\..{3}\..{3}\/.{4})(.)/, "$1-$2");

/** O CPF como o histórico e o webhook externo o mostram. */
export const mascararCpf = (v: string): string => `***.***.***-${v.replace(/\D/g, "").slice(-2)}`;

export type ValorDaResposta = string | number | boolean;

type CampoValidavel = Pick<CampoDoForm, "key" | "type" | "required" | "options">;

const vazio = (v: unknown) => v === undefined || v === null || v === "" || (typeof v === "string" && !v.trim());

/** Uma resposta. `null` = em branco; `erro` = a mensagem que o visitante lê embaixo do campo. */
export function lerResposta(
  campo: CampoValidavel,
  bruto: unknown,
  hoje: Date = new Date(),
): { valor: ValorDaResposta | null } | { erro: string } {
  if (campo.type === "checkbox") {
    const marcado = bruto === true || bruto === "true";
    if (campo.required && !marcado) return { erro: "Marque esta opção para continuar." };
    return { valor: marcado };
  }
  if (vazio(bruto)) {
    // Campo oculto vazio é configuração, não erro de quem preenche.
    if (campo.required && campo.type !== "hidden") return { erro: "Preencha este campo." };
    return { valor: null };
  }
  const texto = String(bruto).trim();
  switch (campo.type) {
    case "email":
      return z.string().email().max(254).safeParse(texto).success ? { valor: texto } : { erro: "Digite um e-mail válido, como nome@email.com." };
    case "phone":
      return /^\+\d{8,15}$/.test(texto) && telefoneValido(texto) ? { valor: texto } : { erro: "Digite um telefone válido, com DDD." };
    case "cpf":
      return isValidCpf(texto) ? { valor: formatarCpf(texto) } : { erro: "Este CPF não é válido. Confira os números." };
    case "cnpj":
      return cnpjValido(texto) ? { valor: formatarCnpj(texto) } : { erro: "Este CNPJ não é válido. Confira os números." };
    case "birthdate": {
      const data = /^\d{4}-\d{2}-\d{2}$/.test(texto) ? new Date(`${texto}T00:00:00Z`) : null;
      const real = data && !Number.isNaN(data.getTime()) && data.toISOString().slice(0, 10) === texto;
      return real && texto >= "1900-01-01" && data <= hoje ? { valor: texto } : { erro: "Digite uma data de nascimento válida." };
    }
    case "number": {
      const n = normalizarNumeroDeFormulario(texto.replace(",", "."));
      return n.ok && n.value !== null ? { valor: n.value } : { erro: "Digite apenas números." };
    }
    case "currency": {
      const n = normalizarMoedaBRLDeFormulario(texto);
      return n.ok && n.value !== null ? { valor: n.value } : { erro: "Digite um valor válido, como 1.500,00." };
    }
    case "nps":
      return /^(10|\d)$/.test(texto) ? { valor: Number(texto) } : { erro: "Escolha uma nota de 0 a 10." };
    case "select":
    case "radio":
      return campo.options.includes(texto) ? { valor: texto } : { erro: "Escolha uma das opções da lista." };
    case "textarea":
      return texto.length <= 2000 ? { valor: texto } : { erro: "Use até 2.000 caracteres." };
    default:
      return texto.length <= 500 ? { valor: texto } : { erro: "Use até 500 caracteres." };
  }
}

export const ERRO_SEM_CONTATO = "Preencha o telefone ou o e-mail para podermos responder.";

export function lerRespostas(
  campos: readonly CampoValidavel[],
  respostas: Record<string, unknown>,
): { valores: Record<string, ValorDaResposta>; erros: Record<string, string> } {
  const valores: Record<string, ValorDaResposta> = {};
  const erros: Record<string, string> = {};
  for (const campo of campos) {
    const lida = lerResposta(campo, respostas[campo.key]);
    if ("erro" in lida) erros[campo.key] = lida.erro;
    else if (lida.valor !== null) valores[campo.key] = lida.valor;
  }
  return { valores, erros };
}

/** O corpo de `POST /api/v1/public/forms/[token]`. */
export const envioPublicoSchema = z.object({
  /** Um por abertura do formulário: o clique duplo e a nova tentativa não duplicam o lead. */
  envio_id: z.string().uuid(),
  respostas: z.record(z.string().max(40), z.union([z.string().max(5000), z.number(), z.boolean(), z.null()])),
  pagina: z.string().max(2000).optional(),
  utm: z.record(z.string().max(40), z.string().max(300)).optional(),
  /** Campo-isca: pessoa não vê, robô preenche. */
  site: z.string().max(500).optional(),
});
export type EnvioPublico = z.infer<typeof envioPublicoSchema>;

/** Só o que é rastreamento conhecido entra no histórico; o resto da query é descartado. */
export const PARAMETROS_DE_RASTREIO = [
  "utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "gclid", "fbclid",
] as const;
