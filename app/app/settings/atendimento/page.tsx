/**
 * Configurações → Distribuição de atendimento (issue #144).
 *
 * A TELA QUE FALTAVA. O rodízio entre atendentes (`settings.routing.mode =
 * round_robin`, worker em `lib/routing/`) e a restrição de visibilidade por
 * atendente (`settings.visibility_mode`, RLS em `fn_can_view_lead` /
 * `fn_can_view_conversation`) existem inteiros no backend desde a fase G4/G5 —
 * e não havia UMA tela no produto que os ligasse. Medido antes de escrever:
 * nenhum arquivo de `app/` ou `components/` consumia `/api/v1/settings/routing`,
 * e `visibility_mode` só aparecia sendo LIDO em `app/app/layout.tsx`.
 *
 * Num produto self-host isso equivale a a feature não existir: a única forma de
 * ligar era `UPDATE` à mão no Postgres. É o anti-exemplo literal de "toda
 * configuração tem superfície" (`docs/doctrine/restricao-de-canal.md`).
 *
 * Gate = manager+, que é o que a matriz da spec 13 §4 dá para
 * "atendimento/routing" — a mesma linha cobre as duas chaves.
 */
import { traduzir } from "@/lib/i18n/dicionario";
import { redirect } from "next/navigation";

import { requireAuth, resolveActiveOrg } from "@/lib/auth/server";
import { DEFAULT_VISIBILITY_MODE, ROLE_RANK, type VisibilityMode } from "@/lib/auth/types";
import { routingConfigSchema } from "@/lib/schemas";
import { createClient } from "@/lib/supabase/server";
import { loadChannelRoutingSettings } from "@/lib/routing/channel-policies";
import { configAssinatura } from "@/lib/messaging/assinatura";
import {
  NaSecao,
  PaginaDeConfiguracao,
  type SecaoDaPagina,
} from "@/components/configuracoes/PaginaDeConfiguracao";
import { AssinaturaForm } from "./_assinatura-form";
import { ChannelRoutingForm } from "./_channels-form";
import { AtendimentoForm } from "./_form";

export const dynamic = "force-dynamic";

const SECOES: readonly SecaoDaPagina[] = [
  { id: "distribuicao", rotulo: "Distribuição", icone: "distribuicao" },
  { id: "ia", rotulo: "IA e equipe", icone: "ia" },
  { id: "numeros", rotulo: "Números", icone: "numeros" },
  { id: "assinatura", rotulo: "Assinatura", icone: "assinatura" },
];

export default async function AtendimentoSettingsPage() {
  const user = await requireAuth();
  const t = (texto: string) => traduzir(texto, user.idioma);
  const activeOrg = await resolveActiveOrg(user);
  if (!activeOrg) redirect("/app");
  if (!(user.is_platform_admin && !user.support) && ROLE_RANK[activeOrg.role] < ROLE_RANK.manager) {
    redirect("/403");
  }

  const supabase = await createClient();
  const { data } = await supabase
    .from("organizations")
    .select("settings")
    .eq("id", activeOrg.orgId)
    .maybeSingle();

  const settings = ((data?.settings as Record<string, unknown> | null) ?? {}) as {
    routing?: unknown;
    visibility_mode?: VisibilityMode;
  };
  // `.catch(...)`: config antiga ou corrompida no jsonb não pode derrubar a
  // tela que serve justamente para consertá-la.
  const routing = routingConfigSchema
    .catch(routingConfigSchema.parse({}))
    .parse(settings.routing ?? {});
  const channels = await loadChannelRoutingSettings(supabase, activeOrg.orgId);
  const assinatura = configAssinatura(settings);
  const assinaturaInicial = {
    humanos: assinatura.humanos,
    ia: assinatura.ia,
    nome_ia: assinatura.nomeIa,
  };

  return (
    <PaginaDeConfiguracao
      titulo={t("Distribuição de atendimento")}
      descricao={t("Quem recebe cada cliente novo, o que cada atendente vê e como a IA divide o trabalho com a equipe.")}
      secoes={SECOES}
    >
      <NaSecao id={["distribuicao", "ia"]}>
        <AtendimentoForm
          initial={{
            ...routing,
            visibility_mode: settings.visibility_mode ?? DEFAULT_VISIBILITY_MODE,
          }}
        />
      </NaSecao>
      <NaSecao id="numeros">
        <ChannelRoutingForm initial={channels} />
      </NaSecao>
      <NaSecao id="assinatura">
        <AssinaturaForm initial={assinaturaInicial} />
      </NaSecao>
    </PaginaDeConfiguracao>
  );
}
