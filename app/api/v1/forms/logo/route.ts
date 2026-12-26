/**
 * POST /api/v1/forms/logo: guarda a imagem do topo de um formulário (multipart, campo `file`).
 *
 * Só guarda o arquivo e devolve o caminho: quem o liga a um formulário é o Salvar do editor.
 * O tipo sai dos bytes, nunca do `Content-Type` que o navegador declara.
 */
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";

import { checkRateLimit } from "@/lib/ai/dispatcher/rate-limit";
import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { BUCKET_DE_LOGOS, caminhoNovoDoLogo, TAMANHO_MAXIMO_DO_LOGO } from "@/lib/branding/logo";
import { extensaoDe, farejarTipo } from "@/lib/branding/logo-arquivo";
import { prefixoDoLogoDoForm, urlDoLogoDoForm } from "@/lib/forms/operacao";
import { traduzir } from "@/lib/i18n/dicionario";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { logger } from "@/lib/logger";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const ENVIOS_POR_JANELA = 20;
const JANELA_SEGUNDOS = 300;

export async function POST(req: NextRequest): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "forms" });
  if (!authz.ok) return authz.response;
  const { user, org } = authz;
  const t = (texto: string) => traduzir(texto, user.idioma);

  const limite = await checkRateLimit(`form-logo:${org.orgId}:${user.id}`, ENVIOS_POR_JANELA, JANELA_SEGUNDOS);
  if (!limite.allowed) {
    return fail("rate_limited", t("Muitas imagens seguidas. Tente em alguns minutos."), 429, {
      requestId,
      headers: { "Retry-After": String(JANELA_SEGUNDOS) },
    });
  }

  const file = (await req.formData().catch(() => null))?.get("file");
  if (!(file instanceof File)) return fail("validation_failed", t("Escolha uma imagem."), 422, { requestId });
  if (file.size > TAMANHO_MAXIMO_DO_LOGO) {
    return fail("payload_too_large", t("A logo precisa ter até 512 KB."), 413, { requestId });
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const tipo = farejarTipo(bytes);
  if (!tipo) return fail("unsupported_media_type", t("A logo precisa ser PNG ou JPG."), 415, { requestId });

  const caminho = caminhoNovoDoLogo(prefixoDoLogoDoForm(org.orgId), extensaoDe(tipo));
  const { error } = await createAdminClient()
    .storage.from(BUCKET_DE_LOGOS)
    .upload(caminho, bytes, { contentType: tipo, upsert: false });
  if (error) {
    logger.error("[forms/logo] envio falhou", { detalhe: error.message, requestId });
    return fail("internal_error", t("Não foi possível salvar a logo. Tente novamente."), 500, { requestId });
  }
  await audit({
    action: "form.logo_uploaded",
    actorUserId: user.id,
    organizationId: org.orgId,
    resourceType: "form",
    requestId,
    metadata: { caminho },
  });
  return ok({ caminho, url: urlDoLogoDoForm(org.orgId, caminho) }, { requestId, status: 201 });
}
