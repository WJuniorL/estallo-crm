import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";

import { ok, fail } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { traduzir } from "@/lib/i18n/dicionario";
import { NPS_COLUNAS, NPS_CONFIG_PADRAO, npsConfigSchema } from "@/lib/nps/config";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/**
 * A configuração do NPS pós-atendimento (`nps_configuracoes`, migration 0760).
 *
 * Só gerente ou acima: o motivo que o cliente escreve é texto dele ligado a uma
 * conversa, e a tabela é só do servidor — o recorte por departamento não a
 * alcança, então a porta é o papel. A organização vem da sessão, nunca do corpo.
 */
export async function GET(): Promise<Response> {
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "nps" });
  if (!authz.ok) return authz.response;
  const t = (text: string) => traduzir(text, authz.user.idioma);
  const { data, error } = await createAdminClient()
    .from("nps_configuracoes")
    .select(NPS_COLUNAS)
    .eq("organization_id", authz.org.orgId)
    .maybeSingle();
  if (error) return fail("internal_error", t("Não foi possível carregar a configuração do NPS."), 500, { requestId });
  // Sem linha = nunca configurou: devolve os padrões, desligado.
  return ok(data ?? NPS_CONFIG_PADRAO, { requestId });
}

export async function PUT(req: NextRequest): Promise<Response> {
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "nps" });
  if (!authz.ok) return authz.response;
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const t = (text: string) => traduzir(text, authz.user.idioma);

  const parsed = npsConfigSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return fail("validation_failed", t("Confira os campos do NPS."), 422, {
      requestId,
      details: parsed.error.flatten(),
    });
  }

  const db = createAdminClient();
  const { data: atual } = await db
    .from("nps_configuracoes")
    .select("habilitada, habilitada_em")
    .eq("organization_id", authz.org.orgId)
    .maybeSingle();
  // `habilitada_em` é a data de corte: só conversa fechada DEPOIS dela recebe a
  // pesquisa. Ligar de novo (ou pela primeira vez) move o corte para agora, para
  // ligar o NPS não disparar pesquisa sobre o atendimento de semanas atrás.
  const ligando = parsed.data.habilitada && !atual?.habilitada;
  const habilitadaEm = ligando ? new Date().toISOString() : (atual?.habilitada_em ?? null);

  const { error } = await db
    .from("nps_configuracoes")
    .upsert(
      { organization_id: authz.org.orgId, ...parsed.data, habilitada_em: habilitadaEm },
      { onConflict: "organization_id" },
    );
  if (error) return fail("internal_error", t("Não foi possível salvar a configuração do NPS."), 500, { requestId });

  void audit({
    action: "nps.config_atualizada",
    actorUserId: authz.user.id,
    organizationId: authz.org.orgId,
    resourceType: "organization",
    resourceId: authz.org.orgId,
    requestId,
    bypassedRls: true,
    metadata: { habilitada: parsed.data.habilitada, publico: parsed.data.publico },
  });
  return ok(parsed.data, { requestId });
}
