import { requireSupportWrite } from "@/lib/impersonate/support";
/**
 * POST /api/v1/automations/retornos/:id/cancel (manager+) — a pessoa desmarca
 * um RETORNO agendado (a promessa avulsa, `cron_jobs`), não uma execução de automação.
 *
 * A tela de Automações mostra os retornos marcados pelo agente; sem esta porta a pessoa via o
 * retorno, discordava e não tinha o que fazer (invariante 2 da doutrina, continuidade nas duas
 * direções). A regra é a MESMA que a capacidade da IA usa (`lib/retornos/retorno.ts`), e o
 * cancelamento emite atividade na timeline — é por ela que o agente descobre, ao
 * retomar, que uma pessoa desmarcou e não deve reagendar o mesmo retorno.
 */
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";

import { ok, fail } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { cancelaRetornoNoCrm } from "@/lib/retornos/retorno-crm";
import { createAdminClient } from "@/lib/supabase/admin";
import { traduzir } from "@/lib/i18n/dicionario";

export const dynamic = "force-dynamic";

const UUID_RX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type RouteCtx = { params: Promise<{ id: string }> };

export async function POST(_req: NextRequest, ctx: RouteCtx): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;

  const requestId = randomUUID();
  const { id } = await ctx.params;
  if (!UUID_RX.test(id)) {
    return fail("invalid_request", "id inválido.", 400, { requestId });
  }

  const authz = await requireRole("manager", { requestId, resource: "automation_returns" });
  if (!authz.ok) return authz.response;
  const t = (texto: string) => traduzir(texto, authz.user.idioma);
  const { user, org } = authz;

  // Admin client porque a operação compartilhada escreve atividade e lê o
  // negócio dono do contato; a organização vem do JWT (requireRole), nunca do
  // caminho nem do body, e toda query da operação filtra por ela.
  const resultado = await cancelaRetornoNoCrm(
    {
      admin: createAdminClient(),
      orgId: org.orgId,
      actor: { type: "user", id: user.id },
      requestId,
    },
    id,
    // Motivo fixo e legível: quem cancela pela tela não escreve texto, e o que
    // importa para o agente é QUEM desmarcou, não uma justificativa inventada.
    { motivo: "desmarcado por uma pessoa da equipe" },
  );

  if (!resultado.ok) {
    if (resultado.codigo === "nao_encontrado") {
      return fail("not_found", t("Retorno não encontrado."), 404, { requestId });
    }
    return fail("already_terminal", t("Este retorno já aconteceu ou já foi cancelado."), 409, {
      requestId,
    });
  }

  void audit({
    action: "followup.cancelled",
    actorUserId: user.id,
    organizationId: org.orgId,
    resourceType: "cron_job",
    resourceId: id,
    requestId,
    metadata: {
      actor_type: "user",
      via: "automacoes",
      contact_id: resultado.retorno.contactId,
      lead_id: resultado.alvo?.leadId ?? null,
    },
  });

  return ok(
    {
      id: resultado.retorno.id,
      status: "cancelado",
      cancelled_at: resultado.retorno.canceladoEm,
    },
    { requestId },
  );
}
