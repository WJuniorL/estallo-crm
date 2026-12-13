import { randomUUID } from "node:crypto";

import type { NextRequest } from "next/server";
import { z } from "zod";

import { fail, ok } from "@/lib/api/wrappers";
import { falhaDaEscritaDePlatformAdmin, requirePlatformAdmin, requirePlatformAdminEscrita } from "@/lib/auth/requirePlatformAdmin";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { logger } from "@/lib/logger";
import { carregarRecargasParaEstorno, solicitarEstornoOtis } from "@/lib/otis/estorno";
import { createAdminClient } from "@/lib/supabase/admin";

type Contexto = { params: Promise<{ id: string }> };
const uuid = z.string().uuid();
const corpoSchema = z.strictObject({ recarga_id: uuid });

export async function GET(_req: NextRequest, { params }: Contexto) {
  const requestId = randomUUID();
  const org = uuid.safeParse((await params).id);
  if (!org.success) return fail("not_found", "Empresa não encontrada.", 404, { requestId });
  try {
    await requirePlatformAdmin();
  } catch {
    return fail("forbidden", "Acesso reservado à administração da plataforma.", 403, { requestId });
  }
  try {
    const compras = await carregarRecargasParaEstorno(createAdminClient(), org.data);
    return ok(compras.slice(0, 100).map(({ sessao_id: _sessao, ...compra }) => compra), { requestId });
  } catch {
    return fail("internal_error", "Não foi possível carregar as recargas.", 500, { requestId });
  }
}

export async function POST(req: NextRequest, { params }: Contexto) {
  const requestId = randomUUID();
  const org = uuid.safeParse((await params).id);
  if (!org.success) return fail("not_found", "Empresa não encontrada.", 404, { requestId });
  const corpo = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return fail("validation_failed", "Recarga inválida.", 422, { requestId });

  const supportDenied = await requireSupportWrite(org.data);
  if (supportDenied) return supportDenied;
  let ator: string;
  try {
    ator = (await requirePlatformAdminEscrita()).user.id;
  } catch (erro) {
    return falhaDaEscritaDePlatformAdmin(erro, requestId);
  }
  try {
    const estado = await solicitarEstornoOtis(createAdminClient(), org.data, corpo.data.recarga_id, ator);
    if (estado === "ausente") return fail("not_found", "Recarga não encontrada.", 404, { requestId });
    if (estado === "uso_excedido") return fail("state_conflict", "O pacote já teve mais de 20 coins usados.", 409, { requestId });
    if (estado === "nao_estornavel") return fail("state_conflict", "A Stripe não liberou o estorno desta compra.", 409, { requestId });
    return ok({ estado }, { requestId });
  } catch (erro) {
    logger.warn("otis.estorno_indisponivel", {
      request_id: requestId, organization_id: org.data, codigo: erro instanceof Error ? erro.name : null,
    });
    return fail("unavailable", "Não foi possível verificar o estorno nesta tentativa.", 503, { requestId });
  }
}
