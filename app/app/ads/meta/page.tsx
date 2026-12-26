/**
 * Análise → Meta Ads, em duas abas: Desempenho (o que a mídia paga entrega) e
 * Conexão (o token de LEITURA da conta de anúncios; `?aba=conexao`).
 *
 * ─── Por que a Conexão é só de `admin` ──────────────────────────────────────
 *
 * O token expõe orçamento e desempenho da conta inteira; quem apenas LÊ
 * (`manager`) não precisa poder trocá-lo. Sem o papel, a aba nem aparece.
 *
 * E ela segue separada de Configurações › Conversões: são credenciais de escopos
 * diferentes, em tabelas diferentes (0214). Dois campos de token parecidos na
 * mesma tela é como se cola o token errado no campo errado.
 *
 * ─── Por que `manager`, e não `viewer` como Desempenho ──────────────────────
 *
 * A vizinha imediata no menu (`/app/metrics`) é aberta a todo mundo porque
 * mostra o funil e a performance de quem atende — e um `agent` vê as PRÓPRIAS
 * pela RLS. Aqui não há recorte por pessoa: orçamento, custo por lead e
 * criativo são da empresa inteira. É o mesmo grau de Evolução da IA e Audit
 * Log, os outros dois vizinhos do grupo, e os dois são `manager`.
 *
 * ─── Por que o token NÃO passa por aqui ─────────────────────────────────────
 *
 * Esta página pergunta apenas SE existe conexão (`existeConexaoDeLeitura`), que
 * não decifra nada. A única forma de garantir que um segredo não chega ao
 * browser é ele não entrar no componente que renderiza HTML — e a tentação de
 * "já que estou lendo a linha, leio o token junto" é exatamente como ele
 * vazaria para um prop de client component.
 */
import Link from "next/link";
import { redirect } from "next/navigation";

import { PaginaDeConfiguracao } from "@/components/configuracoes/PaginaDeConfiguracao";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { requireAuth, resolveActiveOrg } from "@/lib/auth/server";
import { ROLE_RANK } from "@/lib/auth/types";
import { traduzir } from "@/lib/i18n/dicionario";
import { existeConexaoDeLeitura } from "@/lib/plataformas-de-anuncio/credenciais-de-leitura";
import { createAdminClient } from "@/lib/supabase/admin";

import { FormularioDeMetaAds } from "./_components/FormularioDeMetaAds";
import { MetaAdsClient } from "./_components/MetaAdsClient";

export const metadata = { title: "Meta Ads" };
export const dynamic = "force-dynamic";

export default async function MetaAdsPage({
  searchParams,
}: {
  searchParams: Promise<{ aba?: string }>;
}) {
  const { aba } = await searchParams;
  const user = await requireAuth();
  const activeOrg = await resolveActiveOrg(user);
  if (!activeOrg) redirect("/app");
  if (!(user.is_platform_admin && !user.support) && ROLE_RANK[activeOrg.role] < ROLE_RANK.manager) {
    redirect("/403");
  }

  const admin = createAdminClient();
  const conexao = await existeConexaoDeLeitura(admin, activeOrg.orgId, "meta_ads");

  const idioma = user.idioma;
  const t = (texto: string) => traduzir(texto, idioma);
  // Quem NÃO pode conectar não vê a aba Conexão: lê que precisa pedir a alguém.
  const podeConectar =
    (user.is_platform_admin && !user.support) || ROLE_RANK[activeOrg.role] >= ROLE_RANK.admin;

  const desempenho = conexao.conectada ? (
    <MetaAdsClient contaPadrao={conexao.contaPadrao} idioma={idioma} />
  ) : (
    <div className="rounded-md border p-6 text-sm">
      <p className="font-medium">{t("Nenhuma conta de anúncios conectada.")}</p>
      <p className="mt-1 text-muted-foreground">
        {podeConectar
          ? t(
              "Conecte um token de acesso com permissão de leitura de anúncios para ver as campanhas aqui.",
            )
          : t("Peça a quem administra a organização para conectar a conta de anúncios.")}
      </p>
      {podeConectar && (
        <Button asChild variant="outline" className="mt-4">
          <Link href="/app/ads/meta?aba=conexao">{t("Conectar conta de anúncios")}</Link>
        </Button>
      )}
    </div>
  );

  const abaAtual = aba === "conexao" ? "conexao" : "desempenho";

  return (
    <PaginaDeConfiguracao
      larga={conexao.conectada}
      titulo={t("Meta Ads")}
      descricao={t(
        "O desempenho das campanhas que estão trazendo gente para cá. Os números vêm da plataforma no momento em que você clica em Atualizar — nada fica guardado aqui.",
      )}
    >
      {podeConectar ? (
        // A aba mora na URL: assim o botão "Conectar", o voltar do navegador e o
        // endereço antigo (/app/settings/meta-ads) caem sempre na aba certa.
        <Tabs value={abaAtual} className="flex flex-1 flex-col">
          <TabsList>
            <TabsTrigger value="desempenho" asChild>
              <Link href="/app/ads/meta">{t("Desempenho")}</Link>
            </TabsTrigger>
            <TabsTrigger value="conexao" asChild>
              <Link href="/app/ads/meta?aba=conexao">{t("Conexão")}</Link>
            </TabsTrigger>
          </TabsList>
          <TabsContent value="desempenho" className="mt-4">
            {desempenho}
          </TabsContent>
          <TabsContent value="conexao" className="mt-4 flex max-w-[1040px] flex-col gap-6">
            <p className="max-w-[68ch] text-sm text-muted-foreground">
              {t(
                "Conecte um token de acesso para o sistema ler o desempenho das suas campanhas. A conexão é só de leitura: nada é criado, pausado ou alterado na sua conta de anúncios.",
              )}
            </p>
            <div className="rounded-md border border-sky-500/40 bg-sky-500/10 p-4 text-sm">
              {/*
                A permissão exata está escrita aqui porque é o erro nº 1 desta
                integração: um token gerado sem `ads_read` conecta, salva, e só
                falha na hora de ler as campanhas.
              */}
              {t(
                "O token precisa da permissão ads_read. Gere-o no Meta for Developers, na sua conta de aplicativo, e cole abaixo — ele fica guardado criptografado e nunca é mostrado de volta.",
              )}
            </div>
            <FormularioDeMetaAds
              conectada={conexao.conectada}
              contaPadrao={conexao.contaPadrao}
              idioma={idioma}
            />
            {conexao.conectada && (
              <p className="text-sm text-muted-foreground">
                {t(
                  "Para trocar apenas a conta padrão, deixe o campo do token em branco — o token guardado é mantido.",
                )}
              </p>
            )}
          </TabsContent>
        </Tabs>
      ) : (
        desempenho
      )}
    </PaginaDeConfiguracao>
  );
}
