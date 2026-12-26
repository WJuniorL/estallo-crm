/**
 * GET    /api/v1/forms/[id]: um formulário.
 * PATCH  /api/v1/forms/[id]: grava o formulário inteiro (`formularioSchema`), como o editor o tem na tela.
 * DELETE /api/v1/forms/[id]: apaga. O link para de receber; os envios ficam no histórico dos leads.
 */
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { z } from "zod";

import { respostaDeRecusa } from "@/lib/api/recusa";
import { fail, noContent, ok } from "@/lib/api/wrappers";
import { requireRole } from "@/lib/auth/require-role";
import { formularioSchema } from "@/lib/forms/definicao";
import { alterarFormulario, apagarFormulario, lerFormulario } from "@/lib/forms/operacao";
import { traduzir } from "@/lib/i18n/dicionario";
import { requireSupportWrite } from "@/lib/impersonate/support";
import type { DepsDaOperacao } from "@/lib/operacao/entradas-automaticas";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

interface RouteCtx {
  params: Promise<{ id: string }>;
}

async function abrir(ctx: RouteCtx) {
  const requestId = randomUUID();
  const { id } = await ctx.params;
  const authz = await requireRole("manager", { requestId, resource: "forms" });
  if (!authz.ok) return { ok: false as const, response: authz.response };
  const { idioma } = authz.user;
  if (!z.string().uuid().safeParse(id).success) {
    return {
      ok: false as const,
      response: fail("not_found", traduzir("Este formulário não existe mais.", idioma), 404, { requestId }),
    };
  }
  const deps: DepsDaOperacao = {
    supabase: await createClient(),
    organizationId: authz.org.orgId,
    actor: { type: "user", id: authz.user.id, role: authz.org.role },
    requestId,
  };
  return { ok: true as const, id, deps, requestId, idioma };
}

export async function GET(_req: NextRequest, ctx: RouteCtx): Promise<Response> {
  const a = await abrir(ctx);
  if (!a.ok) return a.response;
  try {
    return ok(await lerFormulario(a.deps, a.id), { requestId: a.requestId });
  } catch (err) {
    return respostaDeRecusa(err, a.requestId, a.idioma);
  }
}

export async function PATCH(req: NextRequest, ctx: RouteCtx): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const a = await abrir(ctx);
  if (!a.ok) return a.response;

  const lido = formularioSchema.safeParse(await req.json().catch(() => null));
  if (!lido.success) {
    const problemas = lido.error.issues.map(({ path, message }) => ({ path, message }));
    return fail("validation_failed", problemas[0]!.message, 422, { requestId: a.requestId, details: { problemas } });
  }
  try {
    return ok(await alterarFormulario(a.deps, a.id, lido.data), { requestId: a.requestId });
  } catch (err) {
    return respostaDeRecusa(err, a.requestId, a.idioma);
  }
}

export async function DELETE(_req: NextRequest, ctx: RouteCtx): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const a = await abrir(ctx);
  if (!a.ok) return a.response;
  try {
    await apagarFormulario(a.deps, a.id);
    return noContent(a.requestId);
  } catch (err) {
    return respostaDeRecusa(err, a.requestId, a.idioma);
  }
}
