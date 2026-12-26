import type { SupabaseClient } from "@supabase/supabase-js";

import { executeCallWebhook } from "@/lib/automation/actions/call-webhook";
import { logger } from "@/lib/logger";

import type { EnvioRecebido, FormularioParaReceber } from "./receber";

/**
 * O webhook externo do formulário. É a mesma entrega da ação "Chamar webhook" das automações: mesmo
 * envelope, id de entrega, 3 tentativas, sem seguir redirecionamento e com a guarda contra endereço
 * interno. O resultado vai para a linha do envio, que é onde a equipe procura.
 */
export async function entregarWebhookExterno(
  admin: SupabaseClient,
  form: FormularioParaReceber,
  recebido: EnvioRecebido,
  utm: Record<string, string>,
): Promise<void> {
  const url = form.config.apos.webhook_url;
  if (!url || !recebido.respostas) return;
  const resultado = await executeCallWebhook(
    {
      admin,
      organizationId: form.organization_id,
      ruleId: form.id,
      ruleName: form.name,
      requestId: recebido.captacaoId,
      context: { contact: { id: recebido.contactId, ...recebido.contato } },
      event: {
        id: recebido.captacaoId,
        organization_id: form.organization_id,
        event_type: "form.submitted",
        entity_kind: "contact",
        entity_id: recebido.contactId,
        created_at: new Date().toISOString(),
        payload: {
          form_id: form.id,
          form_name: form.name,
          lead_id: recebido.leadId,
          respostas: recebido.respostas,
          utm,
        },
        metadata: {},
        consumed_by: [],
        attempts: 0,
      },
    },
    { url },
  );
  const { error } = await admin
    .from("webhook_lead_captures")
    .update({ external_webhook_status: resultado.status === "success" ? "entregue" : "falhou" })
    .eq("organization_id", form.organization_id)
    .eq("id", recebido.captacaoId);
  if (resultado.status !== "success" || error) {
    logger.warn("[forms.webhook] entrega do webhook externo não concluída", {
      organization_id: form.organization_id,
      form_id: form.id,
      motivo: resultado.error ?? error?.message,
    });
  }
}
