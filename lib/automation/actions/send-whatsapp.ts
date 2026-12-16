import { assertAgendaEffectSupabase } from "@/lib/agenda/efeito";
import { protecaoAgendaSupabase } from "@/lib/agenda/protecao-followup";
import { z } from "zod";

import { copiarAnexoParaConversa, itemDoFluxoSchema, type ItemDoFluxo } from "@/lib/agent-engine/agent/anexos-do-fluxo";
import { registerAction } from "@/lib/automation/actions";
import { logger } from "@/lib/logger";
import type { ActionCtx, ActionResultDetail } from "@/lib/automation/types";
import { renderTemplate } from "@/lib/automation/template";
import { serviceForAutomation } from "@/lib/atendimento/origem-automacao";
import { esperarRitmo } from "@/lib/messaging/ritmo-entre-envios";
import { sendMessageHandler } from "@/app/api/v1/messages/_handler";
import { reportarEnvio, type MensagemEnviada } from "@/lib/automation/desfecho-do-envio";
import { checarGuardasDeContato } from "@/lib/automation/guarda-do-contato";

async function postponeUntil(ctx: ActionCtx, config: Record<string, unknown>): Promise<string | null> {
  const contato = checarGuardasDeContato(ctx);
  if (contato.ok) {
    const protection = (await protecaoAgendaSupabase(ctx.admin, ctx.organizationId, [contato.contact.id])).get(contato.contact.id)!;
    if (protection.motivo === "leitura_indisponivel") throw new Error("agenda_read_failed");
    if (protection.adiar) return protection.reavaliar_em;
  }
  return null;
}

async function execute(ctx: ActionCtx, config: Record<string, unknown>): Promise<ActionResultDetail> {
  const sessionId = typeof config.channel_session_id === "string" ? config.channel_session_id : null;
  const template = typeof config.template === "string" ? config.template : null;
  const lidos = z.array(itemDoFluxoSchema).min(1).max(10).safeParse(config.items);
  const itens: ItemDoFluxo[] = template ? [{ kind: "text", body: template }] : lidos.success ? lidos.data : [];
  if (!sessionId || !itens.length) {
    return { type: "send_whatsapp_message", status: "failed", error: "missing_config" };
  }
  // Guardas compartilhadas com send_ai_message — ver guarda-do-contato.ts
  // (existe/bloqueado/telefone/consentimento, este último um gate FIXO).
  const guarda = checarGuardasDeContato(ctx);
  if (!guarda.ok) return { type: "send_whatsapp_message", status: "skipped", detail: { reason: guarda.reason } };
  const contact = guarda.contact;

  // O ritmo entre envios é COMPARTILHADO com a ação de IA (mesmo número, mesmo
  // contador) — ver lib/messaging/ritmo-entre-envios.ts.
  try {
    await assertAgendaEffectSupabase(ctx.admin, { organizationId: ctx.organizationId, contactId: contact.id });
    const boundary = await serviceForAutomation(ctx, contact.id, sessionId);
    const conversationId = boundary.conversation_id;
    // Em ordem, parando no primeiro que não saiu.
    let desfecho: ActionResultDetail | null = null;
    for (const item of itens) {
      let midia: string | null = null;
      if (item.kind !== "text") {
        const copia = await copiarAnexoParaConversa(logger, { orgId: ctx.organizationId, conversationId, path: item.path });
        if (!copia.ok) {
          return { type: "send_whatsapp_message", status: "failed", error: "anexo_indisponivel", detail: { explicacao: copia.motivo } };
        }
        midia = copia.storagePath;
      }
      const texto = item.kind === "text" ? item.body : item.kind === "audio" ? "" : (item.caption ?? "");
      const body = renderTemplate(texto, ctx.context);
      await esperarRitmo(sessionId);
      const message = await sendMessageHandler(
        ctx.admin,
        {
          organization_id: ctx.organizationId,
          serviceBoundary: boundary,
          proactiveContext: { organizationId: ctx.organizationId, contactId: contact.id },
          actor: { type: "webhook_source", id: ctx.ruleId },
          requestId: `rule:${ctx.ruleId}`,
        },
        (item.kind === "text"
          ? { conversation_id: conversationId, type: "text", body }
          : {
              conversation_id: conversationId,
              type: item.kind,
              media_storage_path: midia,
              media_mime: item.mime,
              media_size_bytes: item.size_bytes,
              ...(body ? { body } : {}),
            }) as Parameters<typeof sendMessageHandler>[2],
      );
      // O desfecho vem do ESTADO DA MENSAGEM, nunca da ausência de exceção:
      // `sendMessageHandler` marca `failed`/`queued` e devolve normalmente (ver
      // lib/automation/desfecho-do-envio.ts para o defeito medido).
      desfecho = await reportarEnvio(ctx, "send_whatsapp_message", message as unknown as MensagemEnviada, conversationId);
      if (desfecho.status === "failed") break;
    }
    return desfecho!;
  } catch (err) {
    return {
      type: "send_whatsapp_message",
      status: "failed",
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

registerAction({ type: "send_whatsapp_message", postponeUntil, execute });
