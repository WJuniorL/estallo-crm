/**
 * GET  /api/v1/forms: os formulários da empresa, com as contagens de envio.
 * POST /api/v1/forms: cria um. O corpo é o formulário inteiro (`formularioSchema`).
 *
 * A regra vive em `lib/forms/operacao.ts`; aqui só há transporte.
 */
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";

import { respostaDeRecusa } from "@/lib/api/recusa";
import { fail, ok } from "@/lib/api/wrappers";
import { requireRole } from "@/lib/auth/require-role";
import { formularioSchema } from "@/lib/forms/definicao";
import { criarFormulario, listarFormularios } from "@/lib/forms/operacao";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "forms" });
  if (!authz.ok) return authz.response;
  try {
    const formularios = await listarFormularios({
      supabase: await createClient(),
      organizationId: authz.org.orgId,
      actor: { type: "user", id: authz.user.id, role: authz.org.role },
      requestId,
    });
    return ok(formularios, { requestId });
  } catch (err) {
    return respostaDeRecusa(err, requestId, authz.user.idioma);
  }
}

export async function POST(req: NextRequest): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;

  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "forms" });
  if (!authz.ok) return authz.response;

  const lido = formularioSchema.safeParse(await req.json().catch(() => null));
  if (!lido.success) {
    const problemas = lido.error.issues.map(({ path, message }) => ({ path, message }));
    return fail("validation_failed", problemas[0]!.message, 422, { requestId, details: { problemas } });
  }
  try {
    const criado = await criarFormulario(
      {
        supabase: await createClient(),
        organizationId: authz.org.orgId,
        actor: { type: "user", id: authz.user.id, role: authz.org.role },
        requestId,
      },
      lido.data,
    );
    return ok(criado, { requestId, status: 201 });
  } catch (err) {
    return respostaDeRecusa(err, requestId, authz.user.idioma);
  }
}
