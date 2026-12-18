import { requireSupportWrite } from "@/lib/impersonate/support";
/**
 * POST /api/v1/automation-rules/test — "Testar regra": o que a automação faria
 * para um negócio ou contato REAL da organização, sem enviar, gravar nem
 * esperar nada. Não é mutação (nada muda no banco), mas é POST porque leva a
 * regra inteira no corpo — e por isso declara a guarda de suporte como as irmãs.
 *
 * O contexto é hidratado pelo MESMO `buildContext` do motor, filtrado pela
 * organização do papel resolvido; o `lead_id`/`contact_id` do corpo só escolhem
 * a linha DENTRO dela.
 */
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { z } from "zod";

import { ok, fail } from "@/lib/api/wrappers";
import { requireRole } from "@/lib/auth/require-role";
import { exigirAlcanceParaAutomacao } from "@/lib/permissoes/servidor";
import { buildContext } from "@/lib/automation/engine";
import { simularRegra } from "@/lib/automation/simular";
import type { EventRow } from "@/lib/event-log/dispatcher";
import { traduzir } from "@/lib/i18n/dicionario";
import { conditionSchema, condicaoLogicaSchema } from "@/lib/schemas/webhooks";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const bodySchema = z
  .object({
    trigger_event: z.string().min(1).max(80),
    conditions: z.array(conditionSchema).max(10).default([]),
    condition_logic: condicaoLogicaSchema.default("and"),
    actions: z
      .array(
        z.object({
          type: z.string().min(1).max(60),
          config: z.record(z.string(), z.unknown()).optional(),
          only_if: z.object({ conditions: z.array(conditionSchema).max(10), logic: condicaoLogicaSchema.optional() }).optional(),
        }),
      )
      .max(20),
    lead_id: z.string().uuid().optional(),
    contact_id: z.string().uuid().optional(),
  })
  .refine((b) => Boolean(b.lead_id) !== Boolean(b.contact_id), {
    message: "Escolha um negócio OU um contato para testar.",
  });

export async function POST(req: NextRequest): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;

  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "automation_rules" });
  if (!authz.ok) return authz.response;
  const t = (texto: string) => traduzir(texto, authz.user.idioma);
  // Testar avalia a regra contra qualquer negócio ou contato da organização, pela chave de serviço.
  const semAlcance = await exigirAlcanceParaAutomacao(authz.org.orgId, authz.user, requestId);
  if (semAlcance) return semAlcance;

  const parsed = bodySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return fail("invalid_request", t("Dados inválidos."), 400, { requestId, details: parsed.error.flatten() });
  }
  const b = parsed.data;

  const evento = {
    id: requestId,
    organization_id: authz.org.orgId,
    event_type: b.trigger_event,
    entity_kind: b.lead_id ? "crm_lead" : "contact",
    entity_id: b.lead_id ?? b.contact_id ?? null,
    payload: b.lead_id ? { lead_id: b.lead_id } : { contact_id: b.contact_id },
    metadata: {},
  } as unknown as EventRow;

  const context = await buildContext(createAdminClient(), evento);
  if (!context.lead && !context.contact) {
    return fail("not_found", t("Não encontrei esse negócio ou contato nesta empresa."), 404, { requestId });
  }
  return ok(
    simularRegra({
      conditions: b.conditions,
      condition_logic: b.condition_logic,
      actions: b.actions as never,
      context,
    }),
    { requestId },
  );
}
