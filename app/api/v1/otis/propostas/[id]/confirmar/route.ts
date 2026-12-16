/**
 * POST /api/v1/otis/propostas/{id}/confirmar — a pessoa confirma o que o Otis
 * propôs. É o ÚNICO jeito de uma proposta virar ação, e é um ato da sessão dela:
 * o modelo não tem como chamar esta rota.
 *
 * O corpo não é lido: o que se executa é o que está gravado na proposta. Uso
 * único (compare-and-set em `usada_em`), só de quem perguntou, na organização
 * ativa e antes de expirar. A execução é a rota normal do recurso, com o papel,
 * a validação, o limite do plano e a auditoria dela.
 */
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { z } from "zod";

import { POST as criarFunil } from "@/app/api/v1/pipelines/route";
import { POST as criarAgente } from "@/app/api/v1/ai/agents/route";
import { PATCH as editarAutomacao } from "@/app/api/v1/automation-rules/[id]/route";
import { POST as criarAutomacao } from "@/app/api/v1/automation-rules/route";
import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { traduzir } from "@/lib/i18n/dicionario";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { propostaDoOtisSchema, type PropostaDoOtis } from "@/lib/otis/propostas";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/** A chamada à rota do recurso que cumpre cada proposta. */
function chamada(p: PropostaDoOtis) {
  switch (p.acao) {
    case "criar_funil":
      return { caminho: "/api/v1/pipelines", method: "POST", corpo: p.dados, executar: criarFunil };
    case "criar_agente":
      return { caminho: "/api/v1/ai/agents", method: "POST", corpo: p.dados, executar: criarAgente };
    case "criar_automacao":
      return { caminho: "/api/v1/automation-rules", method: "POST", corpo: p.dados, executar: criarAutomacao };
    case "editar_automacao": {
      const { id, regra } = p.dados;
      return {
        caminho: `/api/v1/automation-rules/${id}`,
        method: "PATCH",
        // Alterada pelo Otis, volta desligada: a pessoa revisa antes de ligar.
        corpo: { ...regra, trigger_config: regra.trigger_config ?? {}, is_active: false },
        executar: (req: NextRequest) => editarAutomacao(req, { params: Promise.resolve({ id }) }),
      };
    }
  }
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;
  const requestId = randomUUID();
  const authz = await requireRole("manager", { requestId, resource: "otis_proposta" });
  if (!authz.ok) return authz.response;
  const t = (texto: string) => traduzir(texto, authz.user.idioma);
  const orgId = authz.org.orgId;

  const id = z.string().uuid().safeParse((await ctx.params).id);
  if (!id.success) return fail("validation_failed", t("Proposta inválida."), 422, { requestId });
  const propostaId = id.data;

  const admin = createAdminClient();
  const agora = new Date().toISOString();
  const { data: proposta, error } = await admin
    .from("otis_propostas")
    .update({ usada_em: agora })
    .eq("organization_id", orgId)
    .eq("user_id", authz.user.id)
    .eq("pergunta_id", propostaId)
    .is("usada_em", null)
    .gt("expira_em", agora)
    .select("acao, dados")
    .maybeSingle();
  if (error) return fail("internal_error", t("Não consegui confirmar agora. Tente de novo."), 500, { requestId });
  if (!proposta) {
    return fail("state_conflict", t("Essa proposta expirou ou já foi usada. Peça de novo ao Otis."), 409, { requestId });
  }

  const dados = propostaDoOtisSchema.safeParse(proposta);
  if (!dados.success) {
    await devolver(admin, orgId, propostaId);
    return fail("state_conflict", t("Proposta inválida."), 409, { requestId });
  }
  const destino = chamada(dados.data);
  let resposta: Response;
  try {
    resposta = await destino.executar(
      new NextRequest(new URL(destino.caminho, req.url), {
        method: destino.method,
        headers: { "content-type": "application/json" },
        body: JSON.stringify(destino.corpo),
      }),
    );
  } catch (erro) {
    await devolver(admin, orgId, propostaId);
    throw erro;
  }
  // Recusa (nome repetido, limite do plano) devolve a proposta e mostra o motivo.
  if (!resposta.ok) {
    await devolver(admin, orgId, propostaId);
    return resposta;
  }

  // O cartão na conversa passa a dizer que foi feito.
  const { data: mensagem } = await admin
    .from("messages")
    .select("id, metadata")
    .eq("organization_id", orgId)
    .eq("external_id", `otis-resposta:${propostaId}`)
    .maybeSingle();
  const metadata = mensagem?.metadata as { otis_proposta?: Record<string, unknown> } | null | undefined;
  if (mensagem && metadata?.otis_proposta) {
    await admin
      .from("messages")
      .update({ metadata: { ...metadata, otis_proposta: { ...metadata.otis_proposta, confirmada_em: agora } } as never })
      .eq("organization_id", orgId)
      .eq("id", mensagem.id);
  }

  void audit({
    action: "otis.proposta_confirmada",
    actorUserId: authz.user.id,
    organizationId: orgId,
    resourceType: "otis_proposta",
    resourceId: propostaId,
    requestId,
    metadata: { acao: proposta.acao },
  });
  return ok({ confirmada: true }, { requestId });
}

async function devolver(admin: ReturnType<typeof createAdminClient>, orgId: string, id: string): Promise<void> {
  await admin.from("otis_propostas").update({ usada_em: null }).eq("organization_id", orgId).eq("pergunta_id", id);
}
