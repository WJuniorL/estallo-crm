/**
 * POST /api/v1/public/forms/[token]: o visitante enviou o formulário.
 *
 * Rota pública. A empresa sai do token da URL, nunca do corpo. O que a protege: limite por IP e por
 * formulário, campo-isca contra robô, a mesma validação de campo que a página roda, e o
 * `envio_id`, que impede o clique duplo de criar dois leads.
 *
 * Responde em português: é o que o visitante lê, e ele não tem conta nem idioma escolhido aqui.
 */
import { randomUUID } from "node:crypto";
import { after, type NextRequest } from "next/server";

import { checkRateLimit } from "@/lib/ai/dispatcher/rate-limit";
import { fail, ok } from "@/lib/api/wrappers";
import { consultarAcessoDaAssinatura } from "@/lib/cobranca/acesso-da-assinatura-db";
import { kickLocalPipeline } from "@/lib/dev/kick-local-pipeline";
import {
  envioPublicoSchema,
  ERRO_SEM_CONTATO,
  lerRespostas,
  PARAMETROS_DE_RASTREIO,
} from "@/lib/forms/definicao";
import { lerDefinicao, type LinhaDoFormulario } from "@/lib/forms/operacao";
import { receberEnvio, type FormularioParaReceber } from "@/lib/forms/receber";
import { entregarWebhookExterno } from "@/lib/forms/webhook-externo";
import { ipDoClienteParaInet } from "@/lib/http/ip-do-cliente";
import { logger } from "@/lib/logger";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const POR_IP_NO_MINUTO = 10;
const POR_FORMULARIO_NO_MINUTO = 120;
const TAMANHO_MAXIMO = 64 * 1024;

const FECHADO = "Este formulário não está recebendo respostas.";
const TENTE_DE_NOVO = "Não foi possível enviar agora. Tente de novo em instantes.";

interface RouteCtx {
  params: Promise<{ token: string }>;
}

/** Só endereço http(s), sem a query: ela carrega o rastreio, que já tem coluna, e às vezes sessão. */
function paginaLimpa(bruta: string | undefined): string | null {
  try {
    const url = new URL(bruta ?? "");
    return ["http:", "https:"].includes(url.protocol) ? `${url.origin}${url.pathname}`.slice(0, 500) : null;
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest, ctx: RouteCtx): Promise<Response> {
  const requestId = randomUUID();
  const { token } = await ctx.params;
  const ip = ipDoClienteParaInet(req.headers);

  const limites = await Promise.all([
    checkRateLimit(`form_envio_ip:${ip ?? "sem-ip"}:${token}`, POR_IP_NO_MINUTO, 60),
    checkRateLimit(`form_envio:${token}`, POR_FORMULARIO_NO_MINUTO, 60),
  ]);
  if (limites.some((l) => !l.allowed)) {
    return fail("rate_limited", "Muitas tentativas seguidas. Espere um minuto e envie de novo.", 429, {
      requestId,
      headers: { "Retry-After": "60" },
    });
  }

  const corpo = await req.text();
  if (corpo.length > TAMANHO_MAXIMO) return fail("payload_too_large", TENTE_DE_NOVO, 413, { requestId });
  let bruto: unknown = null;
  try {
    bruto = JSON.parse(corpo);
  } catch {
    // Cai no 400 abaixo.
  }
  const envio = envioPublicoSchema.safeParse(bruto);
  if (!envio.success) return fail("invalid_request", TENTE_DE_NOVO, 400, { requestId });

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("webhook_sources")
    .select("id, organization_id, name, is_active, default_pipeline_id, default_stage_id, form_fields, form_config")
    .eq("path_token", token)
    .eq("kind", "form")
    .maybeSingle();
  if (error) {
    logger.error("[forms.envio] formulário ilegível", { requestId, erro: error.message });
    return fail("internal_error", TENTE_DE_NOVO, 500, { requestId });
  }
  const linha = data as Omit<LinhaDoFormulario, "path_token" | "created_at" | "updated_at"> | null;
  if (!linha?.is_active) return fail("form_closed", FECHADO, 404, { requestId });

  // O robô recebe o mesmo sucesso da pessoa: uma recusa ensinaria a ele qual campo pular.
  if (envio.data.site) return ok({ recebido: true }, { requestId });

  const form: FormularioParaReceber = {
    id: linha.id,
    organization_id: linha.organization_id,
    name: linha.name,
    pipeline_id: linha.default_pipeline_id,
    stage_id: linha.default_stage_id,
    ...lerDefinicao(linha),
  };
  const { valores, erros } = lerRespostas(form.fields, envio.data.respostas);
  if (Object.keys(erros).length) {
    return fail("validation_failed", "Confira os campos marcados.", 422, { requestId, details: { campos: erros } });
  }
  const temContato = form.fields.some(
    (c) => (c.destino === "telefone" || c.destino === "email") && valores[c.key] !== undefined,
  );
  if (!temContato) return fail("validation_failed", ERRO_SEM_CONTATO, 422, { requestId });

  const acesso = await consultarAcessoDaAssinatura(admin, form.organization_id);
  if (acesso.tipo === "somente_leitura") return fail("form_closed", FECHADO, 404, { requestId });

  const utm = Object.fromEntries(
    PARAMETROS_DE_RASTREIO.flatMap((nome) => (envio.data.utm?.[nome] ? [[nome, envio.data.utm[nome]]] : [])),
  );
  const recebido = await receberEnvio(admin, form, {
    envioId: envio.data.envio_id,
    valores,
    utm,
    origin: paginaLimpa(envio.data.pagina),
    remoteIp: ip,
    userAgent: req.headers.get("user-agent"),
  });
  if (!recebido) return fail("internal_error", TENTE_DE_NOVO, 500, { requestId });

  after(async () => {
    await Promise.all([entregarWebhookExterno(admin, form, recebido, utm), kickLocalPipeline(admin)]);
  });
  return ok({ recebido: true }, { requestId });
}
