import { listSelectableChannels, type SelectableChannel } from "@/lib/channels/selectable";
import { createAdminClient } from "@/lib/supabase/admin";
import { capacidadesPadraoDoOnboarding } from "./capacidades-padrao";
import { chaveDaPlataforma, motorDaPlataforma } from "@/lib/ai/modelo-da-plataforma";
import { publishAgentVersion } from "./publish";
interface AgenteDoOnboarding {
  id: string;
  published_version_id: string | null;
}
/** Shared first-publication recipe. Explicit reconciliation never grants tools or pipeline scope.
 * A pre-existing version is preserved and requires selection/review through the editor.
 */
export type PublishOutcome =
  | { published: true }
  | { published: false; reason: "no_channel" }
  /**
   * A instalação não tem a chave de IA. Publicar assim entrega um funcionário
   * que morre em toda mensagem.
   */
  | { published: false; reason: "sem_chave" }
  | { published: false; reason: "failed"; message: string };

function mensagemDoErro(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * Publica a 1ª versão do agente criado no onboarding. **Nunca lança**: devolve
 * o desfecho para quem chama decidir o que a tela mostra.
 *
 * Sem isso, o passo "Configurar IA" gravava só a linha em `ai_agents` — formato
 * do `rag_bot` legado. Só que os dois runtimes atuais (o dispatcher do CRM e o
 * agent-engine) resolvem o agente por
 * `join ai_agent_versions on v.id = a.published_version_id`, então um agente
 * sem versão publicada é invisível para ambos: a pessoa terminava o onboarding
 * com um "Atendente IA" que nunca responderia uma única mensagem.
 */
export async function publishFirstVersion(
  admin: ReturnType<typeof createAdminClient>,
  orgId: string,
  agent: AgenteDoOnboarding,
  systemPrompt: string,
  userId: string,
  selection?: { channelId: string },
): Promise<PublishOutcome> {
  // Já publicado numa passagem anterior: republicar colidiria com
  // `ai_agent_versions_unique_number` sem ganhar nada.
  if (agent.published_version_id) return { published: true };

  // Mesma lista que os seletores das telas de IA: canal arquivado não é destino
  // válido de agente, e publicar uma versão apontando para um deixaria o
  // onboarding terminar com um agente que nunca receberia uma mensagem.
  //
  // Ela LANÇA em erro de banco, e isso é correto lá: um seletor que devolve
  // lista vazia quando a consulta falhou é indistinguível de "esta organização
  // não tem número", e convida a parear de novo um aparelho que já está no ar.
  // Aqui não é um seletor — é a decisão "publica ou fica rascunho", tomada
  // DEPOIS de a linha em `ai_agents` já existir. Deixar o throw subir furava o
  // `CreateAgentResult` (que trata todos os outros pontos de falha) e o passo
  // terminava sem gravar estado, sem audit, sem evento e sem dizer nada na tela.
  let canais: SelectableChannel[];
  try {
    canais = await listSelectableChannels(admin, orgId);
  } catch (err) {
    return { published: false, reason: "failed", message: mensagemDoErro(err) };
  }
  const canal = selection ? canais.find((c) => c.id === selection.channelId) : canais[0];
  if (!canal) return { published: false, reason: "no_channel" };

  // "Em que negócios ele pode mexer". Toda organização nasce com um funil de
  // entrada, criado por gatilho no INSERT de `organizations`. Sem preencher
  // isto, `pipeline_ids` fica vazio — e vazio significa NENHUM, então toda
  // escrita de lead é recusada e o card nunca sai do lugar.
  //
  // Falha ou ausência = escopo vazio, nunca um funil chutado: mexer no funil
  // errado é pior que não mexer em nenhum.
  const { data: funil } = await admin
    .from("crm_pipelines")
    .select("id")
    .eq("organization_id", orgId)
    .eq("is_default", true)
    .eq("is_archived", false)
    .maybeSingle();
  const pipelineIds = !selection && funil?.id ? [funil.id as string] : [];

  // Sem a chave da instalação não se publica: o agente responderia erro em toda
  // mensagem e o dono só descobriria com o primeiro cliente.
  if (!chaveDaPlataforma()) return { published: false, reason: "sem_chave" };

  const { data: version, error: versionErr } = await admin
    .from("ai_agent_versions")
    .insert({
      organization_id: orgId,
      agent_id: agent.id,
      version_number: 1,
      provisioning_origin: selection ? "legacy_reconciliation" : "onboarding",
      system_prompt: systemPrompt,
      // Colunas NOT NULL, gravadas como histórico: quem decide o motor é a plataforma.
      ...motorDaPlataforma(),
      // Sem capacidades o turno não monta ferramenta nenhuma: o agente
      // entregue conversa e não alcança contato, lead nem funil.
      credential_id: null,
      tool_ids: selection ? [] : capacidadesPadraoDoOnboarding(),
      pipeline_ids: pipelineIds,
      channel_session_id: canal.id,
      status: "draft",
      created_by: userId,
    })
    .select("id")
    .single();

  let versionId = version?.id;
  if (!versionId && versionErr?.code === "23505") {
    const { data: existing, error } = await admin
      .from("ai_agent_versions")
      .select("id,provisioning_origin,status")
      .eq("organization_id", orgId)
      .eq("agent_id", agent.id)
      .order("version_number");
    if (error) return { published: false, reason: "failed", message: error.message };
    const own = existing?.length === 1 ? existing[0] : null;
    if (own?.provisioning_origin === (selection ? "legacy_reconciliation" : "onboarding"))
      versionId = own.id;
  }
  if (!versionId)
    return {
      published: false,
      reason: "failed",
      message:
        versionErr?.code === "23505"
          ? "existing_version_requires_review"
          : (versionErr?.message ?? "version_insert_failed"),
    };
  const { data: current } = await admin
    .from("ai_agents")
    .select("published_version_id")
    .eq("organization_id", orgId)
    .eq("id", agent.id)
    .maybeSingle();
  if (current?.published_version_id === versionId) return { published: true };

  const published = await publishAgentVersion(admin, {
    orgId,
    agentId: agent.id,
    versionId,
    expectedProvenance: selection ? "legacy_reconciliation" : "onboarding",
  });
  if (!published.ok) {
    const { data: latest } = await admin
      .from("ai_agents")
      .select("published_version_id")
      .eq("organization_id", orgId)
      .eq("id", agent.id)
      .maybeSingle();
    if (latest?.published_version_id === versionId) return { published: true };
    return { published: false, reason: "failed", message: published.message };
  }

  return { published: true };
}
