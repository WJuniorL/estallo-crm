/**
 * POST   /api/v1/profile/avatar: troca a foto de quem está logado (multipart, campo `file`).
 * DELETE /api/v1/profile/avatar: tira a foto e volta às iniciais.
 *
 * Cada pessoa mexe só na própria foto: o id sai da sessão e decide a pasta. O tipo do
 * arquivo sai dos bytes, nunca do `Content-Type` que o navegador declara.
 */
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";

import { checkRateLimit } from "@/lib/ai/dispatcher/rate-limit";
import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { orgAtivaDaApi } from "@/lib/auth/require-role";
import { loadAuthUser } from "@/lib/auth/server";
import { BUCKET_DE_LOGOS, caminhoNovoDoLogo, TAMANHO_MAXIMO_DO_LOGO } from "@/lib/branding/logo";
import { extensaoDe, farejarTipo, podeApagar } from "@/lib/branding/logo-arquivo";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { logger } from "@/lib/logger";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { CHAVE_DA_FOTO, fotoDoUsuario, prefixoDaFoto } from "@/lib/users/foto-do-usuario";

export const dynamic = "force-dynamic";

const TROCAS_POR_JANELA = 10;
const JANELA_SEGUNDOS = 300;

/** Grava o ponteiro, apaga o arquivo anterior desta pessoa e registra. */
async function trocar(userId: string, caminho: string, requestId: string): Promise<string | null> {
  const supabase = await createClient();
  const { data: antes } = await supabase.auth.getUser();
  const anterior = antes.user?.user_metadata?.[CHAVE_DA_FOTO] as string | undefined;

  const { error } = await supabase.auth.updateUser({ data: { [CHAVE_DA_FOTO]: caminho } });
  if (error) return error.message;

  if (podeApagar(anterior, prefixoDaFoto(userId))) {
    const { error: sobrou } = await createAdminClient()
      .storage.from(BUCKET_DE_LOGOS)
      .remove([anterior!]);
    if (sobrou)
      logger.warn("[perfil/foto] arquivo anterior ficou órfão", { detalhe: sobrou.message });
  }
  const ativa = await orgAtivaDaApi(await loadAuthUser());
  await audit({
    action: "profile.updated",
    actorUserId: userId,
    organizationId: (ativa.ok && ativa.org?.orgId) || null,
    resourceType: "user",
    resourceId: userId,
    requestId,
    metadata: { foto: caminho ? "definida" : "removida" },
  });
  return null;
}

export async function POST(req: NextRequest): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const user = await loadAuthUser();
  if (!user) return fail("unauthenticated", "Faça login.", 401, { requestId });

  const limite = await checkRateLimit(`perfil-foto:${user.id}`, TROCAS_POR_JANELA, JANELA_SEGUNDOS);
  if (!limite.allowed) {
    return fail("rate_limited", "Muitas trocas de foto seguidas. Tente em alguns minutos.", 429, {
      requestId,
      headers: { "Retry-After": String(JANELA_SEGUNDOS) },
    });
  }

  const file = (await req.formData().catch(() => null))?.get("file");
  if (!(file instanceof File))
    return fail("validation_failed", "Escolha uma imagem.", 422, { requestId });
  if (file.size > TAMANHO_MAXIMO_DO_LOGO)
    return fail("payload_too_large", "A foto precisa ter até 512 KB.", 413, { requestId });

  const bytes = new Uint8Array(await file.arrayBuffer());
  const tipo = farejarTipo(bytes);
  if (!tipo)
    return fail("unsupported_media_type", "A foto precisa ser PNG ou JPG.", 415, { requestId });

  const caminho = caminhoNovoDoLogo(prefixoDaFoto(user.id), extensaoDe(tipo));
  const { error } = await createAdminClient()
    .storage.from(BUCKET_DE_LOGOS)
    .upload(caminho, bytes, { contentType: tipo, upsert: false });
  if (error) {
    logger.error("[perfil/foto] envio falhou", { detalhe: error.message, requestId });
    return fail("internal_error", "Não foi possível salvar a foto. Tente novamente.", 500, {
      requestId,
    });
  }

  const erro = await trocar(user.id, caminho, requestId);
  if (erro) {
    // O ponteiro não mudou: o arquivo novo é que ficaria órfão.
    await createAdminClient().storage.from(BUCKET_DE_LOGOS).remove([caminho]);
    logger.error("[perfil/foto] gravação falhou", { detalhe: erro, requestId });
    return fail("internal_error", "Não foi possível salvar a foto. Tente novamente.", 500, {
      requestId,
    });
  }
  return ok({ avatar_url: fotoDoUsuario(user.id, { [CHAVE_DA_FOTO]: caminho }) }, { requestId });
}

export async function DELETE(): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const user = await loadAuthUser();
  if (!user) return fail("unauthenticated", "Faça login.", 401, { requestId });
  const erro = await trocar(user.id, "", requestId);
  if (erro) {
    logger.error("[perfil/foto] remoção falhou", { detalhe: erro, requestId });
    return fail("internal_error", "Não foi possível salvar a foto. Tente novamente.", 500, {
      requestId,
    });
  }
  return ok({ avatar_url: null }, { requestId });
}
