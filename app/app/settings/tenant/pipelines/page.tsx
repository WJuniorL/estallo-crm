import { redirect } from "next/navigation";

import { requireAuth, resolveActiveOrg } from "@/lib/auth/server";
import { podeAdministrarEmpresa } from "@/lib/auth/pode-administrar-empresa";
import { ROLE_RANK } from "@/lib/auth/types";
import { createClient } from "@/lib/supabase/server";
import { traduzir } from "@/lib/i18n/dicionario";
import { TelaDeConfiguracaoDoFunil } from "./_tela";
import type { AbaDaConfig, FunilDaLista } from "./_estado";

export const dynamic = "force-dynamic";

const ABAS: AbaDaConfig[] = ["etapas", "movimentacao", "ganho-perda", "campos"];

/**
 * ⚠️ A PÁGINA É manager+, A EDIÇÃO DE VOCABULÁRIO E MOTIVOS CONTINUA admin.
 *
 * O mapeamento do funil do agente e as etapas são configuração de operação — a rota que as grava
 * exige manager. O Painel de Evolução (manager+) manda o dono da operação para cá quando aponta a
 * lacuna; se a página fosse admin-only, o CTA levaria metade dos usuários autorizados a um 403.
 *
 * Vocabulário, motivos e exigências de motivo NÃO afrouxaram: `PUT .../config` recusa quem não é
 * admin se esses campos mudarem, e a tela os mostra desabilitados — esconder o que a rota recusaria
 * é honestidade, não permissão nova.
 */
export default async function PipelinesSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ funil?: string; aba?: string }>;
}) {
  const user = await requireAuth();
  const activeOrg = await resolveActiveOrg(user);
  if (!activeOrg) redirect("/app");
  if (!(user.is_platform_admin && !user.support) && ROLE_RANK[activeOrg.role] < ROLE_RANK.manager) {
    redirect("/403");
  }
  const podeEditarConfig = podeAdministrarEmpresa(user, activeOrg);

  const supabase = await createClient();
  const { data } = await supabase
    .from("crm_pipelines")
    .select("id, name, is_default, is_client_pipeline, is_archived")
    .eq("organization_id", activeOrg.orgId)
    .order("position");
  const { data: etapas } = await supabase
    .from("crm_stages")
    .select("pipeline_id")
    .eq("organization_id", activeOrg.orgId)
    .eq("is_archived", false);
  const contagem = new Map<string, number>();
  for (const e of etapas ?? []) contagem.set(e.pipeline_id as string, (contagem.get(e.pipeline_id as string) ?? 0) + 1);

  const funis: FunilDaLista[] = (data ?? []).map((f) => ({
    id: f.id as string,
    name: f.name as string,
    is_archived: f.is_archived as boolean,
    is_default: f.is_default as boolean,
    is_client_pipeline: (f.is_client_pipeline as boolean | null) ?? false,
    etapas: contagem.get(f.id as string) ?? 0,
  }));

  const params = await searchParams;
  // O funil de origem do link direto vale se for desta organização e estiver ativo; senão, o último
  // acesso (preferência do navegador) ou o primeiro ativo é escolhido pelo cliente.
  const funilInicialId = funis.find((f) => f.id === params.funil && !f.is_archived)?.id ?? null;
  // Etapas é a entrada padrão quando não há aba explícita.
  const abaInicial = ABAS.find((a) => a === params.aba) ?? "etapas";

  return (
    <div className="flex h-full min-h-0 flex-col p-4 sm:p-6">
      <h1 className="sr-only">{traduzir("Etapas do funil", user.idioma)}</h1>
      <TelaDeConfiguracaoDoFunil
        funis={funis}
        funilInicialId={funilInicialId}
        abaInicial={abaInicial}
        podeEditarConfig={podeEditarConfig}
      />
    </div>
  );
}
