import type { SupabaseClient } from "@supabase/supabase-js";

import { createAdminClient } from "@/lib/supabase/admin";
import type { EventHandler, HandlerResult } from "@/lib/event-log/dispatcher";
import { logger } from "@/lib/logger";

import { abrirAvisoDeDetrator } from "./aviso-detrator";
import { enviarTextoDoNps, liberarEnvio, type PesquisaParaEnvio } from "./enviar";

export const NPS_RESPOSTA_HANDLER_KEY = "nps-resposta.v1";

type Pesquisa = PesquisaParaEnvio & {
  estado: string;
  nota: number | null;
};

/** Carimba ANTES de enviar: o carimbo é a garantia, o envio é o que pode falhar (envio em dobro é pior). */
async function carimbar(
  admin: SupabaseClient,
  p: Pesquisa,
  coluna: "motivo_pedido_em" | "agradecimento_enviado_em",
): Promise<boolean> {
  const { data } = await admin
    .from("nps_pesquisas")
    .update({ [coluna]: new Date().toISOString() })
    .eq("id", p.id)
    .eq("organization_id", p.organization_id)
    .is(coluna, null)
    .select("id")
    .maybeSingle();
  return data != null;
}

async function falar(admin: SupabaseClient, p: Pesquisa, texto: string, requestId: string) {
  const liberacao = await liberarEnvio(admin, p);
  if (!liberacao.ok) return liberacao.motivo;
  await enviarTextoDoNps(admin, { ...p, canalId: liberacao.canalId }, texto, requestId);
  return "enviado";
}

/**
 * Consome `nps.resposta_registrada` (emitido por `trg_nps_captura_resposta`):
 * pede o motivo, agradece e abre o aviso de nota baixa. A nota em si já foi
 * gravada pelo banco, na transação da mensagem.
 */
export const npsRespostaHandler: EventHandler = {
  key: NPS_RESPOSTA_HANDLER_KEY,
  // Sai mensagem para o cliente: org parada não fala (e não volta na reativação).
  naOrgParada: "pula",
  events: ["nps.resposta_registrada"],
  async handle(row): Promise<HandlerResult> {
    const npsId = typeof row.payload.nps_id === "string" ? row.payload.nps_id : null;
    if (!npsId) return { consumer_key: NPS_RESPOSTA_HANDLER_KEY, status: "skipped", detail: "evento sem nps_id" };

    try {
      const admin = createAdminClient();
      const { data: p } = await admin
        .from("nps_pesquisas")
        .select("id, organization_id, conversation_id, contact_id, service_revision, channel_session_id, estado, nota")
        .eq("id", npsId)
        .eq("organization_id", row.organization_id)
        .maybeSingle();
      if (!p) return { consumer_key: NPS_RESPOSTA_HANDLER_KEY, status: "skipped", detail: "pesquisa sumiu" };
      const pesquisa = p as Pesquisa;

      const { data: cfg } = await admin
        .from("nps_configuracoes")
        .select("texto_motivo, agradecer, texto_agradecimento, motivo_abaixo_de")
        .eq("organization_id", row.organization_id)
        .maybeSingle();
      if (!cfg) return { consumer_key: NPS_RESPOSTA_HANDLER_KEY, status: "skipped", detail: "sem configuração" };

      const requestId = `nps-resposta:${pesquisa.id}`;
      let feito = "nada";

      if (pesquisa.estado === "aguardando_motivo") {
        if (await carimbar(admin, pesquisa, "motivo_pedido_em")) {
          feito = `motivo:${await falar(admin, pesquisa, cfg.texto_motivo as string, requestId)}`;
        }
      } else if (pesquisa.estado === "respondida") {
        if (cfg.agradecer && (await carimbar(admin, pesquisa, "agradecimento_enviado_em"))) {
          feito = `agradecimento:${await falar(admin, pesquisa, cfg.texto_agradecimento as string, requestId)}`;
        }
        if (pesquisa.nota !== null && pesquisa.nota < Number(cfg.motivo_abaixo_de)) {
          if (await abrirAvisoDeDetrator(admin, { ...pesquisa, nota: pesquisa.nota })) feito += " aviso";
        }
      }
      return { consumer_key: NPS_RESPOSTA_HANDLER_KEY, status: feito === "nada" ? "skipped" : "ok", detail: feito };
    } catch (err) {
      logger.warn("[nps] resposta não tratada", { detail: err instanceof Error ? err.message : String(err) });
      return {
        consumer_key: NPS_RESPOSTA_HANDLER_KEY,
        status: "error",
        detail: err instanceof Error ? err.message : String(err),
      };
    }
  },
};
