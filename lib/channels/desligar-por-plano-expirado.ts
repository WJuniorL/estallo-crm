import { randomBytes } from "node:crypto";

import type { SupabaseClient } from "@supabase/supabase-js";

import { audit } from "@/lib/audit";
import { consultarAcessoDaAssinatura } from "@/lib/cobranca/acesso-da-assinatura-db";
import { logger } from "@/lib/logger";
import { despareaVoz } from "@/lib/voice/desparear";
import { getWacallsClient } from "@/lib/wacalls/client";
import { getWahaClient } from "@/lib/waha/client";

import {
  CHANNEL_PROVIDER_META,
  CHANNEL_PROVIDER_OTIS,
  CHANNEL_PROVIDER_SOCIAL,
  CHANNEL_PROVIDER_WACALLS,
  CHANNEL_PROVIDER_WAHA,
} from "./capabilities";
import { fecharAvisoDePausaDoCanalArquivado } from "./central-de-pausa";
import { desligarCanaisInventariados, inventariarCanaisDaOrganizacao } from "./desligar-da-organizacao";
import { disconnectSocialAccount } from "./social/store";

/** As linhas arquivadas preservam o histórico e saem da lista de canais ativos. */
export async function desligarCanaisPorPlanoExpirado(admin: SupabaseClient, orgId: string): Promise<void> {
  const { data: ativos, error } = await admin
    .from("channel_sessions")
    .select("id, provider, wacalls_session_id, zernio_account_id, updated_at")
    .eq("organization_id", orgId)
    .is("archived_at", null)
    .neq("provider", CHANNEL_PROVIDER_OTIS);
  if (error) throw new Error(`canais_ilegiveis: ${error.code ?? "sem_codigo"}`);
  if (!ativos?.length) return;

  const inventario = await inventariarCanaisDaOrganizacao(admin, orgId);
  const canais = new Map(inventario.canais.map((canal) => [canal.id, canal]));
  let falhas = 0;
  for (const ativo of ativos) {
    const acesso = await consultarAcessoDaAssinatura(admin, orgId);
    if (acesso.tipo !== "somente_leitura") break;
    const canal = canais.get(ativo.id);
    if (!canal) continue;

    try {
      if (ativo.provider === CHANNEL_PROVIDER_SOCIAL) {
        if (!ativo.zernio_account_id) throw new Error("conta_social_ausente");
        await disconnectSocialAccount(admin, orgId, ativo.zernio_account_id, true);
      } else if (ativo.provider === CHANNEL_PROVIDER_WACALLS && ativo.wacalls_session_id) {
        const voz = getWacallsClient();
        if (!voz) throw new Error("transporte_de_voz_indisponivel");
        await despareaVoz(admin, voz, orgId);
      } else {
        if (ativo.provider === CHANNEL_PROVIDER_WAHA || ativo.provider === CHANNEL_PROVIDER_META) {
          if (ativo.provider === CHANNEL_PROVIDER_WAHA && !getWahaClient()) {
            throw new Error("transporte_de_mensagem_indisponivel");
          }
          const [desfecho] = await desligarCanaisInventariados({ canais: [canal], sessaoDeVoz: null });
          if (desfecho?.desfecho === "falhou") throw new Error("transporte_recusou_desligamento");
        }

        // Parceiros com webhook configurado no próprio painel são desligados
        // aqui revogando o caminho de entrega e arquivando o canal.
        const agora = new Date().toISOString();
        const { data: arquivado, error: erroAoArquivar } = await admin
          .from("channel_sessions")
          .update({
            archived_at: agora,
            status: "STOPPED",
            last_status_change_at: agora,
            webhook_path_token: randomBytes(24).toString("hex"),
          })
          .eq("id", ativo.id)
          .eq("organization_id", orgId)
          .eq("updated_at", ativo.updated_at)
          .is("archived_at", null)
          .select("id")
          .maybeSingle();
        if (erroAoArquivar) throw new Error("canal_nao_arquivado");
        if (!arquivado) continue;
        await fecharAvisoDePausaDoCanalArquivado(admin, { id: ativo.id, organization_id: orgId });
      }

      void audit({
        action: "channel.archived",
        actorUserId: null,
        organizationId: orgId,
        resourceType: "channel_session",
        resourceId: ativo.id,
        bypassedRls: true,
        metadata: { motivo: "plano_expirado" },
      });
    } catch {
      falhas += 1;
      logger.warn("cobranca.canal_nao_desligado", { organization_id: orgId, channel_session_id: ativo.id });
    }
  }
  if (falhas) throw new Error("canais_com_desligamento_pendente");
}
