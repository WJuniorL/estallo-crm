import type { NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";

import { fail } from "@/lib/api/wrappers";
import { falhaDaEscritaDePlatformAdmin, requirePlatformAdminEscrita } from "@/lib/auth/requirePlatformAdmin";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { moduloLigado } from "@/lib/instalacao/modulos";
import { createAdminClient } from "@/lib/supabase/admin";

const corpoSchema = z.strictObject({ ate: z.string().datetime({ offset: true }) });

/** Compatibilidade com abas antigas. O prazo agora vale igualmente para todas as empresas. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const requestId = randomUUID();
  const tenant = z.string().uuid().safeParse((await params).id);
  if (!tenant.success) return fail("not_found", "Empresa não encontrada.", 404, { requestId });
  const corpo = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return fail("validation_failed", "Informe a data do prazo.", 400, { requestId });

  const supportDenied = await requireSupportWrite(tenant.data);
  if (supportDenied) return supportDenied;
  try {
    await requirePlatformAdminEscrita();
  } catch (err) {
    return falhaDaEscritaDePlatformAdmin(err, requestId);
  }
  if (!(await moduloLigado(createAdminClient(), "cobranca"))) {
    return fail("not_found", "Empresa não encontrada.", 404, { requestId });
  }
  return fail("state_conflict", "O prazo de renovação é de cinco dias corridos após o vencimento.", 409, { requestId });
}
