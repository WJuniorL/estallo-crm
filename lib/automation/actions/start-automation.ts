/** Ação `start_automation` — começa outra automação (de início manual) para o mesmo contato. */
import { registerAction } from "@/lib/automation/actions";
import { iniciarAutomacao } from "@/lib/automation/iniciar-automacao";
import type { ActionCtx, ActionResultDetail } from "@/lib/automation/types";

const TYPE = "start_automation";

export async function executeStartAutomation(
  ctx: ActionCtx,
  config: Record<string, unknown>,
): Promise<ActionResultDetail> {
  const ruleId = typeof config.automation_id === "string" ? config.automation_id : null;
  if (!ruleId) return { type: TYPE, status: "failed", error: "missing_config" };

  const contato = ctx.context.contact as { id?: string } | undefined;
  const lead = ctx.context.lead as { contact_id?: string | null } | undefined;
  const contactId = contato?.id ?? lead?.contact_id;
  if (!contactId) return { type: TYPE, status: "skipped", detail: { reason: "no_contact" } };

  const anterior = Number((ctx.event.payload as { profundidade?: unknown } | null)?.profundidade ?? 0);
  const r = await iniciarAutomacao(ctx.admin, {
    organizationId: ctx.organizationId,
    ruleId,
    contactId,
    origem: `rule:${ctx.ruleId}`,
    profundidade: anterior + 1,
  });
  if (r.ok) return { type: TYPE, status: "success" };
  return {
    type: TYPE,
    status: r.motivo === "automacao_desligada" ? "skipped" : "failed",
    error: r.motivo,
    detail: { reason: r.motivo },
  };
}

registerAction({ type: TYPE, execute: executeStartAutomation });
