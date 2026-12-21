/**
 * A PESQUISA DE NPS — o cron que pergunta e o que fecha o que ninguém respondeu.
 *
 * Uma rodada faz duas coisas, nesta ordem:
 *
 * 1. **Expira** (`fn_nps_expirar`): a pesquisa que passou do prazo, ou cuja
 *    conversa já não está fechada na MESMA revisão. Só a expirada POR PRAZO leva
 *    a mensagem de encerramento (se a organização ligou): nas outras a conversa
 *    já reabriu e a mensagem chegaria deslocada. Nota baixa que ficou sem motivo
 *    também abre o aviso na Central.
 * 2. **Pergunta** (`fn_nps_candidatas`): conversa encerrada há `atraso_minutos`,
 *    atendida por quem o público escolheu, do contato que não respondeu a uma
 *    pesquisa nos últimos `intervalo_dias_por_contato`.
 *
 * ⚠️ O envio usa o `conversation_id` que a pesquisa já tem e NUNCA
 * `ensureConversation`: ele chama `fn_service_begin`, que reabre a conversa
 * fechada — e reabri-la para perguntar "como foi o atendimento" é o defeito que
 * este módulo existe para evitar.
 *
 * O carimbo (a linha `enviando`) vem ANTES do envio: se o envio falha ou o
 * processo morre, a pesquisa não é refeita — perguntar duas vezes é pior que não
 * perguntar. `unique (organization_id, conversation_id, service_revision)` é a
 * garantia, e a corrida entre duas rodadas se resolve em 23505.
 */
import { randomUUID } from "node:crypto";

import type { NextRequest } from "next/server";

import { ok, fail } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { autorizaCron } from "@/lib/auth/cron-auth";
import { logger } from "@/lib/logger";
import { abrirAvisoDeDetrator } from "@/lib/nps/aviso-detrator";
import { enviarTextoDoNps, liberarEnvio } from "@/lib/nps/enviar";
import { idsDeOrgsParadas, OrgNaoOperanteError } from "@/lib/organizacao/operante";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const LIMITE_POR_RODADA = 50;

interface Candidata {
  organization_id: string;
  conversation_id: string;
  contact_id: string;
  service_revision: number | string;
  channel_session_id: string | null;
  tipo_atendimento: "humano" | "ia";
  atendente_user_id: string | null;
  ai_agent_id: string | null;
  texto_pergunta: string;
  expira_em_horas: number;
}

interface Expirada {
  id: string;
  organization_id: string;
  conversation_id: string;
  contact_id: string;
  channel_session_id: string | null;
  service_revision: number | string;
  nota: number | null;
  abaixo_do_limiar: boolean;
  avisar: boolean;
  texto_expiracao: string | null;
}

async function handle(req: NextRequest): Promise<Response> {
  const requestId = randomUUID();
  if (!autorizaCron(req)) {
    return fail("forbidden", "Cron secret missing or invalid.", 403, { requestId });
  }

  const admin = createAdminClient();
  // `fn_nps_candidatas` já exclui organização parada no banco; esta é a segunda
  // cerca, a régua do produto, para quem chega aqui por outro caminho.
  const paradas = new Set(await idsDeOrgsParadas(admin));
  const pulados: Record<string, number> = {};
  const pular = (motivo: string) => {
    pulados[motivo] = (pulados[motivo] ?? 0) + 1;
  };
  let enviadas = 0;
  let encerradas = 0;
  let avisos = 0;

  // ── 1 · O que venceu ────────────────────────────────────────────────────
  const { data: expiradas, error: erroExpirar } = await admin.rpc("fn_nps_expirar");
  if (erroExpirar) logger.error("[nps] fn_nps_expirar falhou", { error: erroExpirar.message, requestId });
  for (const e of (expiradas ?? []) as Expirada[]) {
    if (paradas.has(e.organization_id)) {
      pular("org_nao_operante");
      continue;
    }
    try {
      if (e.abaixo_do_limiar && e.nota !== null) {
        if (await abrirAvisoDeDetrator(admin, { ...e, nota: e.nota })) avisos += 1;
      }
      if (e.avisar && e.texto_expiracao) {
        const { data: carimbo } = await admin
          .from("nps_pesquisas")
          .update({ aviso_expiracao_enviado_em: new Date().toISOString() })
          .eq("id", e.id)
          .eq("organization_id", e.organization_id)
          .is("aviso_expiracao_enviado_em", null)
          .select("id")
          .maybeSingle();
        if (!carimbo) continue;
        const liberacao = await liberarEnvio(admin, e);
        if (!liberacao.ok) {
          pular(`encerramento_${liberacao.motivo}`);
          continue;
        }
        await enviarTextoDoNps(admin, { ...e, canalId: liberacao.canalId }, e.texto_expiracao, `nps-encerramento:${e.id}`);
        encerradas += 1;
      }
    } catch (err) {
      if (err instanceof OrgNaoOperanteError) pular("org_nao_operante");
      else {
        logger.error("[nps] encerramento falhou", { pesquisa: e.id, error: String(err), requestId });
        pular("erro_no_encerramento");
      }
    }
  }

  // ── 2 · Quem recebe a pergunta ──────────────────────────────────────────
  const { data: candidatas, error: erroCandidatas } = await admin.rpc("fn_nps_candidatas", {
    p_limite: LIMITE_POR_RODADA,
  });
  if (erroCandidatas) {
    logger.error("[nps] fn_nps_candidatas falhou", { error: erroCandidatas.message, requestId });
  }
  for (const c of (candidatas ?? []) as Candidata[]) {
    if (paradas.has(c.organization_id)) {
      pular("org_nao_operante");
      continue;
    }

    // O CARIMBO ANTES DO ENVIO. 23505 = outra rodada pegou este atendimento.
    const { data: criada, error: erroClaim } = await admin
      .from("nps_pesquisas")
      .insert({
        organization_id: c.organization_id,
        conversation_id: c.conversation_id,
        contact_id: c.contact_id,
        service_revision: c.service_revision,
        tipo_atendimento: c.tipo_atendimento,
        atendente_user_id: c.atendente_user_id,
        ai_agent_id: c.ai_agent_id,
        channel_session_id: c.channel_session_id,
        estado: "enviando",
      })
      .select("id")
      .single();
    if (erroClaim) {
      if (erroClaim.code !== "23505") {
        logger.error("[nps] carimbo falhou", { error: erroClaim.message, requestId });
        pular("carimbo_falhou");
      }
      continue;
    }
    const pesquisa = { ...c, id: criada.id as string };
    const encerrar = (estado: "falhou" | "expirada", expiradaPor?: string) =>
      admin
        .from("nps_pesquisas")
        .update({ estado, ...(expiradaPor ? { expirada_por: expiradaPor } : {}) })
        .eq("id", pesquisa.id)
        .eq("organization_id", c.organization_id);

    try {
      const liberacao = await liberarEnvio(admin, pesquisa);
      if (!liberacao.ok) {
        // Janela fechada não muda sozinha dentro deste atendimento: expira. O
        // resto (canal fora do ar, contato que saiu) também não se refaz — a
        // próxima chance é o próximo fechamento.
        if (liberacao.motivo === "janela_fechada") await encerrar("expirada", "janela_fechada");
        else await encerrar("falhou");
        pular(liberacao.motivo);
        continue;
      }
      const mensagemId = await enviarTextoDoNps(
        admin,
        { ...pesquisa, canalId: liberacao.canalId },
        c.texto_pergunta,
        `nps-pergunta:${pesquisa.id}`,
      );
      const agora = new Date();
      const { error: erroEstado } = await admin
        .from("nps_pesquisas")
        .update({
          estado: "aguardando_nota",
          enviada_em: agora.toISOString(),
          prazo_ate: new Date(agora.getTime() + c.expira_em_horas * 3_600_000).toISOString(),
          pergunta_message_id: mensagemId,
        })
        .eq("id", pesquisa.id)
        .eq("organization_id", c.organization_id);
      if (erroEstado) logger.error("[nps] estado pós-envio não gravou", { error: erroEstado.message, requestId });
      enviadas += 1;
    } catch (err) {
      await encerrar("falhou");
      if (err instanceof OrgNaoOperanteError) pular("org_nao_operante");
      else {
        logger.error("[nps] envio falhou", { pesquisa: pesquisa.id, error: String(err), requestId });
        pular("erro_no_envio");
      }
    }
  }

  // Rodada que não perguntou a ninguém NÃO é mutação e não audita (CLAUDE.md,
  // §Audit log; `cron-audita-so-quando-ha-efeito.test.ts` varre esta pasta).
  if (enviadas > 0) {
    await audit({
      action: "nps.pesquisa_enviada",
      resourceType: "nps_pesquisa",
      requestId,
      metadata: { enviadas, encerradas, avisos, pulados },
    });
  }

  return ok(
    { candidatas: (candidatas ?? []).length, enviadas, encerradas, avisos, pulados },
    { requestId },
  );
}

export const GET = handle;
export const POST = handle;
