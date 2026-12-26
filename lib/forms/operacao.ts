/**
 * Ler, criar, alterar e apagar FORMULÁRIOS (`webhook_sources` com `kind = 'form'`).
 *
 * As rotas são fachada: aqui ficam a validação que depende do banco e a auditoria. Todo acesso
 * filtra `organization_id` e `kind`, então um webhook nunca é editado como formulário.
 */
import { randomBytes } from "node:crypto";

import { ApiError } from "@/lib/api/types";
import { audit } from "@/lib/audit";
import { assertDestinoResolvidoSeguro } from "@/lib/automation/outbound-ip";
import { assertSafeOutboundUrl } from "@/lib/automation/outbound-url";
import { baseDoStorage, BUCKET_DE_LOGOS, caminhoBateComPrefixo, urlPublicaDoLogo } from "@/lib/branding/logo";
import { logger } from "@/lib/logger";
import { autoriaDaMudanca } from "@/lib/operacao/autoria";
import { destinoValido, type DepsDaOperacao } from "@/lib/operacao/entradas-automaticas";
import { createAdminClient } from "@/lib/supabase/admin";

import {
  campoDoFormSchema,
  configDoFormSchema,
  formularioNovo,
  type CampoDoForm,
  type ConfigDoForm,
  type Formulario,
  type FormularioInput,
} from "./definicao";

const COLUNAS =
  "id, organization_id, name, is_active, path_token, default_pipeline_id, default_stage_id, form_fields, form_config, created_at, updated_at";

export interface LinhaDoFormulario {
  id: string;
  organization_id: string;
  name: string;
  is_active: boolean;
  path_token: string;
  default_pipeline_id: string | null;
  default_stage_id: string | null;
  form_fields: unknown;
  form_config: unknown;
  created_at: string;
  updated_at: string;
}

export const prefixoDoLogoDoForm = (orgId: string): string => `formularios/${orgId}/`;

export function urlDoLogoDoForm(orgId: string, caminho: string | null): string | null {
  const base = baseDoStorage();
  return caminho && base && caminhoBateComPrefixo(caminho, prefixoDoLogoDoForm(orgId))
    ? urlPublicaDoLogo(caminho, base)
    : null;
}

/** O que está gravado, tolerante: um campo que o contrato não reconhece mais sai, sem derrubar a tela. */
export function lerDefinicao(linha: Pick<LinhaDoFormulario, "form_fields" | "form_config" | "id">): {
  fields: CampoDoForm[];
  config: ConfigDoForm;
} {
  const fields = (Array.isArray(linha.form_fields) ? linha.form_fields : []).flatMap((bruto) => {
    const campo = campoDoFormSchema.safeParse(bruto);
    return campo.success ? [campo.data] : [];
  });
  const lida = configDoFormSchema.safeParse(linha.form_config);
  if (!lida.success) logger.warn("[forms] configuração gravada fora do contrato, usando o padrão", { form_id: linha.id });
  return { fields, config: lida.success ? lida.data : formularioNovo().config };
}

type Resumo = { envios: number; oportunidades: number; campanha_top: string | null };
const SEM_ENVIOS: Resumo = { envios: 0, oportunidades: 0, campanha_top: null };

function paraFormulario(linha: LinhaDoFormulario, resumo: Resumo = SEM_ENVIOS): Formulario {
  const { fields, config } = lerDefinicao(linha);
  return {
    id: linha.id,
    token: linha.path_token,
    name: linha.name,
    is_active: linha.is_active,
    pipeline_id: linha.default_pipeline_id,
    stage_id: linha.default_stage_id,
    fields,
    config,
    logo_url: urlDoLogoDoForm(linha.organization_id, config.estilo.logo),
    created_at: linha.created_at,
    updated_at: linha.updated_at,
    ...resumo,
  };
}

function falhaDoBanco(deps: DepsDaOperacao, mensagem: string | undefined): ApiError {
  return new ApiError(500, "internal_error", undefined, deps.requestId, mensagem ?? "form_write_failed");
}

async function resumos(deps: DepsDaOperacao): Promise<Map<string, Resumo>> {
  const { data, error } = await deps.supabase.rpc("fn_forms_resumo", { p_org: deps.organizationId });
  if (error) throw falhaDoBanco(deps, error.message);
  return new Map(
    ((data ?? []) as Array<{ form_id: string } & Resumo>).map((r) => [
      r.form_id,
      { envios: Number(r.envios), oportunidades: Number(r.oportunidades), campanha_top: r.campanha_top },
    ]),
  );
}

export async function listarFormularios(deps: DepsDaOperacao): Promise<Formulario[]> {
  const [{ data, error }, contagem] = await Promise.all([
    deps.supabase
      .from("webhook_sources")
      .select(COLUNAS)
      .eq("organization_id", deps.organizationId)
      .eq("kind", "form")
      .order("created_at", { ascending: false }),
    resumos(deps),
  ]);
  if (error) throw falhaDoBanco(deps, error.message);
  return ((data ?? []) as unknown as LinhaDoFormulario[]).map((l) => paraFormulario(l, contagem.get(l.id)));
}

async function linhaDaOrg(deps: DepsDaOperacao, id: string): Promise<LinhaDoFormulario> {
  const { data, error } = await deps.supabase
    .from("webhook_sources")
    .select(COLUNAS)
    .eq("organization_id", deps.organizationId)
    .eq("kind", "form")
    .eq("id", id)
    .maybeSingle();
  if (error) throw falhaDoBanco(deps, error.message);
  if (!data) throw new ApiError(404, "not_found", undefined, deps.requestId, "Este formulário não existe mais.");
  return data as unknown as LinhaDoFormulario;
}

export async function lerFormulario(deps: DepsDaOperacao, id: string): Promise<Formulario> {
  const [linha, contagem] = await Promise.all([linhaDaOrg(deps, id), resumos(deps)]);
  return paraFormulario(linha, contagem.get(id));
}

export interface ProblemaDoFormulario {
  path: (string | number)[];
  message: string;
}

/** O que só o banco (ou o DNS) sabe responder. Devolve no mesmo formato dos erros do schema. */
async function conferir(deps: DepsDaOperacao, f: FormularioInput): Promise<void> {
  const problemas: ProblemaDoFormulario[] = [];

  if (f.pipeline_id && f.stage_id) {
    try {
      await destinoValido(deps, f.pipeline_id, f.stage_id);
    } catch (erro) {
      if (!(erro instanceof ApiError) || erro.status !== 422) throw erro;
      problemas.push({ path: ["stage_id"], message: erro.message ?? "Escolha uma etapa em uso." });
    }
  }

  const responsavel = f.config.responsavel_id;
  if (responsavel) {
    // Cliente admin: a RLS só mostra a cada pessoa a própria linha de vínculo.
    const { data } = await createAdminClient()
      .from("user_organizations")
      .select("role")
      .eq("organization_id", deps.organizationId)
      .eq("user_id", responsavel)
      .is("revoked_at", null)
      .maybeSingle();
    if (!data || data.role === "viewer") {
      problemas.push({ path: ["config", "responsavel_id"], message: "Esta pessoa não atende mais nesta empresa. Escolha outro responsável." });
    }
  }

  const personalizados = f.fields.flatMap((campo, i) =>
    campo.campo && (campo.destino === "campo_contato" || campo.destino === "campo_lead")
      ? [{ i, chave: campo.campo, entidade: campo.destino === "campo_lead" ? "lead" : "contact" }]
      : [],
  );
  if (personalizados.length) {
    const { data, error } = await deps.supabase
      .from("custom_field_definitions")
      .select("entity, key")
      .eq("organization_id", deps.organizationId);
    if (error) throw falhaDoBanco(deps, error.message);
    const existentes = new Set((data ?? []).map((d) => `${d.entity}:${d.key}`));
    for (const p of personalizados) {
      if (existentes.has(`${p.entidade}:${p.chave}`)) continue;
      problemas.push({ path: ["fields", p.i, "campo"], message: "Este campo personalizado foi apagado. Selecione outro." });
    }
  }

  const { logo } = f.config.estilo;
  if (logo && !caminhoBateComPrefixo(logo, prefixoDoLogoDoForm(deps.organizationId))) {
    problemas.push({ path: ["config", "estilo", "logo"], message: "Envie a logo de novo." });
  }

  const webhook = f.config.apos.webhook_url;
  if (webhook) {
    try {
      assertSafeOutboundUrl(webhook);
      await assertDestinoResolvidoSeguro(new URL(webhook).hostname);
    } catch {
      problemas.push({
        path: ["config", "apos", "webhook_url"],
        message: "Não dá para enviar dados a este endereço. Use um endereço público, começando com https://.",
      });
    }
  }

  if (problemas.length) {
    throw new ApiError(422, "validation_failed", { problemas }, deps.requestId, problemas[0]!.message);
  }
}

const paraColunas = (f: FormularioInput) => ({
  name: f.name,
  is_active: f.is_active,
  default_pipeline_id: f.pipeline_id,
  default_stage_id: f.stage_id,
  form_fields: f.fields,
  form_config: f.config,
});

async function registrar(deps: DepsDaOperacao, action: "form.created" | "form.updated" | "form.deleted", id: string, metadata: Record<string, unknown>) {
  await audit({
    action,
    actorUserId: deps.actor.type === "user" ? deps.actor.id : null,
    organizationId: deps.organizationId,
    resourceType: "form",
    resourceId: id,
    requestId: deps.requestId,
    metadata,
  });
}

export async function criarFormulario(deps: DepsDaOperacao, f: FormularioInput): Promise<Formulario> {
  await conferir(deps, f);
  const { data, error } = await deps.supabase
    .from("webhook_sources")
    .insert({
      ...paraColunas(f),
      organization_id: deps.organizationId,
      created_by_user_id: deps.actor.type === "user" ? deps.actor.id : null,
      kind: "form",
      // Identidade pública do link, não segredo: por isso volta na resposta.
      path_token: randomBytes(24).toString("base64url"),
      ...autoriaDaMudanca(deps.actor),
    })
    .select(COLUNAS)
    .single();
  // O limite do plano vem na mensagem do gatilho; quem traduz é `respostaDeRecusa`.
  if (error || !data) throw falhaDoBanco(deps, error?.message);
  const linha = data as unknown as LinhaDoFormulario;
  await registrar(deps, "form.created", linha.id, { name: f.name, campos: f.fields.length });
  return paraFormulario(linha);
}

export async function alterarFormulario(deps: DepsDaOperacao, id: string, f: FormularioInput): Promise<Formulario> {
  const antes = await linhaDaOrg(deps, id);
  await conferir(deps, f);
  const { data, error } = await deps.supabase
    .from("webhook_sources")
    .update({ ...paraColunas(f), updated_at: new Date().toISOString(), ...autoriaDaMudanca(deps.actor) })
    .eq("organization_id", deps.organizationId)
    .eq("kind", "form")
    .eq("id", id)
    .select(COLUNAS)
    .single();
  if (error || !data) throw falhaDoBanco(deps, error?.message);
  const logoAntigo = lerDefinicao(antes).config.estilo.logo;
  if (logoAntigo && logoAntigo !== f.config.estilo.logo) await apagarLogo(deps.organizationId, logoAntigo);
  await registrar(deps, "form.updated", id, {
    name: f.name,
    campos: f.fields.length,
    ...(antes.is_active !== f.is_active ? { is_active: f.is_active } : {}),
  });
  return paraFormulario(data as unknown as LinhaDoFormulario, (await resumos(deps)).get(id));
}

export async function apagarFormulario(deps: DepsDaOperacao, id: string): Promise<void> {
  const antes = await linhaDaOrg(deps, id);
  const { error } = await deps.supabase
    .from("webhook_sources")
    .delete()
    .eq("organization_id", deps.organizationId)
    .eq("kind", "form")
    .eq("id", id);
  if (error) throw falhaDoBanco(deps, error.message);
  const { logo } = lerDefinicao(antes).config.estilo;
  if (logo) await apagarLogo(deps.organizationId, logo);
  await registrar(deps, "form.deleted", id, { name: antes.name });
}

/** Melhor esforço: arquivo órfão no Storage não desfaz o que a pessoa acabou de salvar. */
async function apagarLogo(orgId: string, caminho: string): Promise<void> {
  if (!caminhoBateComPrefixo(caminho, prefixoDoLogoDoForm(orgId))) return;
  const { error } = await createAdminClient().storage.from(BUCKET_DE_LOGOS).remove([caminho]);
  if (error) logger.warn("[forms] logo anterior ficou no Storage", { erro: error.message });
}
