/**
 * `/f/<token>`: o formulário que o visitante preenche, direto no link ou dentro do iframe que
 * `public/embed/formulario.js` põe no site do cliente. Sem login: a empresa sai do token.
 */
import type { Metadata } from "next";
import { cache } from "react";

import { consultarAcessoDaAssinatura } from "@/lib/cobranca/acesso-da-assinatura-db";
import { paraPublico } from "@/lib/forms/definicao";
import { lerDefinicao, urlDoLogoDoForm } from "@/lib/forms/operacao";
import { traduzir } from "@/lib/i18n/dicionario";
import { IDIOMA_PADRAO } from "@/lib/i18n/idiomas";
import { createAdminClient } from "@/lib/supabase/admin";

import { PaginaDoFormulario } from "./PaginaDoFormulario";

export const dynamic = "force-dynamic";

const carregar = cache(async (token: string) => {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("webhook_sources")
    .select("id, organization_id, is_active, form_fields, form_config")
    .eq("path_token", token)
    .eq("kind", "form")
    .maybeSingle();
  if (error) throw new Error(`formulario_ilegivel: ${error.code ?? "sem_codigo"}`);
  if (!data?.is_active) return null;
  const acesso = await consultarAcessoDaAssinatura(admin, data.organization_id);
  if (acesso.tipo === "somente_leitura") return null;
  const definicao = lerDefinicao(data);
  return {
    dados: paraPublico({ token, ...definicao }, urlDoLogoDoForm(data.organization_id, definicao.config.estilo.logo)),
    rastrearWhatsapp: definicao.config.apos.rastrear_whatsapp,
  };
});

type Props = {
  params: Promise<{ token: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const form = await carregar((await params).token);
  // `absolute`: a página é do cliente, não leva "· Estallo CRM" no título.
  return { title: { absolute: form?.dados.textos.titulo || "Formulário" }, robots: { index: false, follow: false } };
}

export default async function Pagina({ params, searchParams }: Props) {
  const [form, query] = await Promise.all([carregar((await params).token), searchParams]);
  if (!form) {
    return (
      <main className="grid min-h-dvh place-items-center p-6 text-center">
        <p className="text-base text-text">{traduzir("Este formulário não está recebendo respostas.", IDIOMA_PADRAO)}</p>
      </main>
    );
  }
  const texto = Object.fromEntries(
    Object.entries(query).flatMap(([k, v]) => (typeof v === "string" ? [[k, v.slice(0, 2000)]] : [])),
  );
  return <PaginaDoFormulario {...form} query={texto} />;
}
