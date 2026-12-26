/**
 * O ENVIO DE UM FORMULÁRIO vira contato, lead e linha no histórico.
 *
 * Roda com o admin client (a página é pública): toda leitura e escrita filtra pela organização do
 * FORMULÁRIO, resolvida pelo token na rota, nunca por algo que o visitante mandou.
 *
 * Contato que já existe só ganha o que estava em branco. Quem preenche um formulário público não
 * provou ser a pessoa daquele cadastro, então nunca troca nome, telefone, e-mail ou CPF dela.
 */
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

import { patchContactHandler } from "@/app/api/v1/contacts/_handler";
import { createLeadHandler, updateLeadHandler } from "@/app/api/v1/leads/_handler";
import type { HandlerCtx } from "@/lib/api/handlers/types";
import { ApiError } from "@/lib/api/types";
import { audit } from "@/lib/audit";
import { canonicalPhoneBR } from "@/lib/channels/phone-variants";
import { encontrarContatoPorTelefoneComNome } from "@/lib/channels/contato-por-telefone";
import { camposCpfParaGravar, hashCpf } from "@/lib/contacts/cpf";
import { normalizarTags } from "@/lib/contacts/tag-normalizada";
import { logger } from "@/lib/logger";
import type { ContactPatch } from "@/lib/schemas/contacts";
import {
  motivoDaRecusaDaCriacao,
  registrarCaptacao,
  type DesfechoDaCaptacao,
  type MotivoDaRecusa,
} from "@/lib/webhooks/captacao";

import { mascararCpf, type CampoDoForm, type ConfigDoForm, type ValorDaResposta } from "./definicao";

export interface FormularioParaReceber {
  id: string;
  organization_id: string;
  name: string;
  pipeline_id: string | null;
  stage_id: string | null;
  fields: CampoDoForm[];
  config: ConfigDoForm;
}

export interface EnvioParaReceber {
  envioId: string;
  valores: Record<string, ValorDaResposta>;
  utm: Record<string, string>;
  origin: string | null;
  remoteIp: string | null;
  userAgent: string | null;
}

export interface EnvioRecebido {
  captacaoId: string;
  desfecho: DesfechoDaCaptacao;
  contactId: string | null;
  leadId: string | null;
  /** O que segue para o webhook externo, com CPF mascarado. `null` = nada a enviar. */
  respostas: Record<string, ValorDaResposta> | null;
  contato: { name: string | null; email: string | null; phone_number: string | null };
}

const FONTE = "formulario";

/** As respostas separadas pelo destino que o dono do formulário escolheu. */
export function separarPorDestino(campos: readonly CampoDoForm[], valores: Record<string, ValorDaResposta>) {
  const contato: Partial<Record<"nome" | "email" | "telefone" | "cpf" | "nascimento", string>> = {};
  const camposDoContato: Record<string, ValorDaResposta> = {};
  const camposDoLead: Record<string, ValorDaResposta> = {};
  const historico: Record<string, ValorDaResposta> = {};
  const respostas: Record<string, ValorDaResposta> = {};
  for (const campo of campos) {
    const valor = valores[campo.key];
    if (valor === undefined) continue;
    const visivel = campo.type === "cpf" ? mascararCpf(String(valor)) : valor;
    respostas[campo.key] = visivel;
    switch (campo.destino) {
      case "nome":
      case "email":
      case "telefone":
        // Nome, telefone e e-mail têm coluna própria no histórico.
        contato[campo.destino] = String(valor);
        continue;
      case "cpf":
      case "nascimento":
        contato[campo.destino] = String(valor);
        break;
      case "campo_contato":
        if (campo.campo) camposDoContato[campo.campo] = valor;
        break;
      case "campo_lead":
        if (campo.campo) camposDoLead[campo.campo] = valor;
        break;
    }
    historico[campo.key] = visivel;
  }
  return { contato, camposDoContato, camposDoLead, historico, respostas };
}

type Definicao = { entity: string; key: string; type: string; options: Array<{ value: string; label: string }> | null };

/**
 * Só grava em campo personalizado que ainda existe, e na opção que o cadastro conhece: o formulário
 * mostra o rótulo ("Até R$ 5 mil") e o CRM guarda o valor (`ate_5k`). O que não couber fica no histórico.
 */
export function paraCampoPersonalizado(
  valores: Record<string, ValorDaResposta>,
  definicoes: readonly Definicao[],
  entidade: "contact" | "lead",
): Record<string, unknown> {
  const saida: Record<string, unknown> = {};
  for (const [chave, valor] of Object.entries(valores)) {
    const def = definicoes.find((d) => d.entity === entidade && d.key === chave);
    if (!def) continue;
    if (def.type === "select" || def.type === "multiselect") {
      const opcao = (def.options ?? []).find((o) => o.label === valor || o.value === valor);
      const gravado = opcao?.value ?? String(valor);
      saida[chave] = def.type === "multiselect" ? [gravado] : gravado;
    } else {
      saida[chave] = valor;
    }
  }
  return saida;
}

async function contatoAtivoPorEmail(admin: SupabaseClient, org: string, email: string): Promise<string | null> {
  const { data } = await admin
    .from("contacts")
    .select("id")
    .eq("organization_id", org)
    .eq("email_normalized", email.trim().toLowerCase())
    .is("is_merged_into", null)
    .maybeSingle();
  return (data?.id as string | undefined) ?? null;
}

async function cpfJaTemDono(admin: SupabaseClient, org: string, cpf: string): Promise<boolean> {
  const { data } = await admin
    .from("contacts")
    .select("id")
    .eq("organization_id", org)
    .eq("cpf_hash", hashCpf(cpf))
    .is("is_merged_into", null)
    .limit(1);
  return (data ?? []).length > 0;
}

interface DadosDoContato {
  nome?: string;
  email?: string;
  telefone?: string;
  cpf?: string;
  nascimento?: string;
}

async function acharContato(admin: SupabaseClient, org: string, dados: DadosDoContato): Promise<string | null> {
  if (dados.telefone) {
    const achado = await encontrarContatoPorTelefoneComNome(admin, org, dados.telefone);
    if (achado) return achado.id;
  }
  return dados.email ? contatoAtivoPorEmail(admin, org, dados.email) : null;
}

/** Preenche só o que estava em branco. Falha aqui não derruba o envio: o contato já existe. */
async function completarContato(
  admin: SupabaseClient,
  ctx: HandlerCtx,
  id: string,
  dados: DadosDoContato,
  camposDoContato: Record<string, unknown>,
  etiquetas: string[],
): Promise<void> {
  const org = ctx.organization_id;
  const { data } = await admin
    .from("contacts")
    .select("name, email, phone_number, birthdate, cpf_hash, tags, custom_fields")
    .eq("organization_id", org)
    .eq("id", id)
    .maybeSingle();
  if (!data) return;
  const patch: ContactPatch = {};
  if (dados.nome && !data.name) patch.name = dados.nome;
  if (dados.telefone && !data.phone_number) patch.phone_number = dados.telefone;
  if (dados.email && !data.email && !(await contatoAtivoPorEmail(admin, org, dados.email))) patch.email = dados.email;
  if (dados.nascimento && !data.birthdate) patch.birthdate = dados.nascimento;
  if (dados.cpf && !data.cpf_hash && !(await cpfJaTemDono(admin, org, dados.cpf))) patch.cpf = dados.cpf;

  const atuais = (data.custom_fields ?? {}) as Record<string, unknown>;
  const novos = Object.entries(camposDoContato).filter(([k]) => atuais[k] === undefined || atuais[k] === null || atuais[k] === "");
  if (novos.length) patch.custom_fields = { ...atuais, ...Object.fromEntries(novos) };

  const tags = (data.tags ?? []) as string[];
  const faltam = etiquetas.filter((e) => !tags.includes(e));
  if (faltam.length) patch.tags = [...tags, ...faltam];

  if (Object.keys(patch).length === 0) return;
  try {
    await patchContactHandler(admin, ctx, id, patch);
  } catch (erro) {
    logger.warn("[forms.receber] contato existente não foi completado", {
      organization_id: org,
      request_id: ctx.requestId,
      erro: erro instanceof Error ? erro.message : String(erro),
    });
  }
}

/** O contato deste envio: o que já existe (por telefone, depois por e-mail) ou um novo. */
async function resolverContato(
  admin: SupabaseClient,
  ctx: HandlerCtx,
  form: FormularioParaReceber,
  dados: DadosDoContato,
  camposDoContato: Record<string, unknown>,
  etiquetas: string[],
  utm: Record<string, string>,
): Promise<string | null> {
  const org = ctx.organization_id;
  const existente = await acharContato(admin, org, dados);
  if (existente) {
    await completarContato(admin, ctx, existente, dados, camposDoContato, etiquetas);
    return existente;
  }

  const cpf = dados.cpf && !(await cpfJaTemDono(admin, org, dados.cpf)) ? await camposCpfParaGravar(admin, dados.cpf) : {};
  const { data, error } = await admin
    .from("contacts")
    .insert({
      organization_id: org,
      name: dados.nome ?? dados.telefone ?? dados.email,
      phone_number: dados.telefone ?? null,
      email: dados.email ?? null,
      birthdate: dados.nascimento ?? null,
      custom_fields: camposDoContato,
      tags: etiquetas,
      source: FONTE,
      source_metadata: { ...utm, webhook_source_id: form.id },
      ...cpf,
    })
    .select("id")
    .maybeSingle();
  if (data) return data.id as string;
  if (error?.code === "23505") {
    // Dois envios da mesma pessoa ao mesmo tempo: o outro venceu, usa o contato dele.
    const vencedor = await acharContato(admin, org, dados);
    if (vencedor) return vencedor;
  }
  logger.error("[forms.receber] contato não foi criado", {
    organization_id: org,
    form_id: form.id,
    request_id: ctx.requestId,
    erro: error?.message,
  });
  return null;
}

async function leadAberto(admin: SupabaseClient, form: FormularioParaReceber, contactId: string) {
  const { data } = await admin
    .from("crm_leads")
    .select("id, tags")
    .eq("organization_id", form.organization_id)
    .eq("pipeline_id", form.pipeline_id!)
    .eq("contact_id", contactId)
    .eq("status", "open")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data as { id: string; tags: string[] | null } | null;
}

/** O envio com este id já entrou? A segunda batida (clique duplo, rede que caiu na volta) não repete nada. */
async function jaRecebido(admin: SupabaseClient, form: FormularioParaReceber, envioId: string): Promise<EnvioRecebido | null> {
  const { data } = await admin
    .from("webhook_lead_captures")
    .select("id, lead_id, contact_id")
    .eq("organization_id", form.organization_id)
    .eq("webhook_source_id", form.id)
    .eq("request_id", envioId)
    .limit(1)
    .maybeSingle();
  if (!data) return null;
  return {
    captacaoId: data.id as string,
    desfecho: "duplicado",
    contactId: (data.contact_id as string | null) ?? null,
    leadId: (data.lead_id as string | null) ?? null,
    respostas: null,
    contato: { name: null, email: null, phone_number: null },
  };
}

export async function receberEnvio(
  admin: SupabaseClient,
  form: FormularioParaReceber,
  envio: EnvioParaReceber,
): Promise<EnvioRecebido | null> {
  const repetido = await jaRecebido(admin, form, envio.envioId);
  if (repetido) return repetido;

  const org = form.organization_id;
  const ctx: HandlerCtx = {
    organization_id: org,
    actor: { type: "webhook_source", id: form.id },
    requestId: envio.envioId,
  };
  const partes = separarPorDestino(form.fields, envio.valores);
  const { nome, email, telefone, cpf, nascimento } = partes.contato;
  const dados: DadosDoContato = { nome, email, cpf, nascimento, telefone: telefone ? canonicalPhoneBR(telefone) : undefined };
  const etiquetas = normalizarTags(form.config.etiquetas);

  const usaPersonalizado = Object.keys(partes.camposDoContato).length + Object.keys(partes.camposDoLead).length > 0;
  const { data: defs } = usaPersonalizado
    ? await admin.from("custom_field_definitions").select("entity, key, type, options").eq("organization_id", org)
    : { data: [] };
  const definicoes = (defs ?? []) as Definicao[];
  const camposDoContato = paraCampoPersonalizado(partes.camposDoContato, definicoes, "contact");
  const camposDoLead = paraCampoPersonalizado(partes.camposDoLead, definicoes, "lead");

  const contactId = await resolverContato(admin, ctx, form, dados, camposDoContato, etiquetas, envio.utm);
  const captacaoId = randomUUID();
  const registro = {
    id: captacaoId,
    organizationId: org,
    webhookSourceId: form.id,
    sourceKind: "form" as const,
    sourceName: form.name,
    contactId,
    capturedName: nome ?? null,
    capturedPhone: dados.telefone ?? null,
    capturedEmail: email ?? null,
    fields: partes.historico,
    utm: envio.utm,
    remoteIp: envio.remoteIp,
    userAgent: envio.userAgent,
    origin: envio.origin,
    requestId: envio.envioId,
  };
  if (!contactId) {
    // Sem `request_id`: a nova tentativa da pessoa precisa valer, e não cair como repetida.
    await registrarCaptacao(admin, { ...registro, requestId: null, outcome: "recusado", rejectReason: "erro_inesperado" });
    return null;
  }

  let desfecho: DesfechoDaCaptacao = "contato";
  let motivo: MotivoDaRecusa | null = null;
  let leadId: string | null = null;
  if (form.pipeline_id && form.stage_id) {
    try {
      const aberto = form.config.reenvio === "atualizar" ? await leadAberto(admin, form, contactId) : null;
      if (aberto) {
        const tags = aberto.tags ?? [];
        const faltam = etiquetas.filter((e) => !tags.includes(e));
        await updateLeadHandler(admin, ctx, aberto.id, {
          custom_fields: camposDoLead,
          ...(faltam.length ? { tags: [...tags, ...faltam] } : {}),
        });
        leadId = aberto.id;
        desfecho = "atualizado";
      } else {
        const lead = await createLeadHandler(
          admin,
          ctx,
          {
            pipeline_id: form.pipeline_id,
            stage_id: form.stage_id,
            title: nome ?? dados.telefone ?? email ?? "Lead sem nome",
            contact_id: contactId,
            owner_user_id: form.config.responsavel_id,
            // Responsável que saiu da empresa não pode derrubar o envio: o lead nasce sem dono.
            dono_herdado: true,
            tags: etiquetas,
            source: FONTE,
            custom_fields: camposDoLead,
            source_metadata: { ...envio.utm, webhook_source_id: form.id },
            external_id: envio.envioId,
          },
          { exigirCamposDaEtapa: false },
        );
        leadId = String(lead.id);
        desfecho = "criado";
      }
    } catch (erro) {
      if (!(erro instanceof ApiError)) throw erro;
      if (erro.message?.includes("uniq_crm_leads_org_source_external")) {
        return (await jaRecebido(admin, form, envio.envioId)) ?? {
          captacaoId, desfecho: "duplicado", contactId, leadId: null, respostas: null,
          contato: { name: null, email: null, phone_number: null },
        };
      }
      // O contato e as respostas já estão salvos. A pessoa não tem o que corrigir, então ela vê
      // sucesso e a equipe vê o motivo em Envios.
      desfecho = "recusado";
      motivo = erro.code === "forbidden" ? "contato_pessoal" : motivoDaRecusaDaCriacao(erro);
      logger.warn("[forms.receber] envio salvo sem lead", {
        organization_id: org, form_id: form.id, request_id: envio.envioId, motivo, erro: erro.message,
      });
    }
  }

  const aceito = desfecho !== "recusado";
  await registrarCaptacao(admin, {
    ...registro,
    leadId,
    outcome: desfecho,
    rejectReason: motivo,
    externalWebhookStatus: aceito && form.config.apos.webhook_url ? "pendente" : null,
  });
  await admin
    .from("webhook_sources")
    .update({ last_received_at: new Date().toISOString() })
    .eq("organization_id", org)
    .eq("id", form.id);

  if (aceito) {
    // Só ids: o event_log não passa pela anonimização da LGPD, as respostas ficam na captação.
    const { error } = await admin.rpc("emit_event", {
      p_event_type: "form.submitted",
      p_entity_kind: "contact",
      p_entity_id: contactId,
      p_payload: { form_id: form.id, capture_id: captacaoId, contact_id: contactId, lead_id: leadId },
      p_metadata: { request_id: envio.envioId },
      p_organization_id: org,
    });
    if (error) {
      logger.error("[forms.receber] form.submitted não foi emitido", {
        organization_id: org, form_id: form.id, request_id: envio.envioId, erro: error.message,
      });
    }
  }
  await audit({
    action: "form.submission_received",
    organizationId: org,
    resourceType: "form",
    resourceId: form.id,
    requestId: envio.envioId,
    metadata: { capture_id: captacaoId, outcome: desfecho, lead_id: leadId },
  });

  return {
    captacaoId, desfecho, contactId, leadId,
    respostas: aceito ? partes.respostas : null,
    contato: { name: nome ?? null, email: email ?? null, phone_number: dados.telefone ?? null },
  };
}
