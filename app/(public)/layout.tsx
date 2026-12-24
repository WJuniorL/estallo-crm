import { LogotipoDoProduto } from "@/components/branding/MarcaDoProduto";
import { DEFAULT_APP_NAME } from "@/lib/branding";
import { createClient } from "@/lib/supabase/server";
import { IdiomaProvider } from "@/lib/i18n/IdiomaProvider";
import { traduzir } from "@/lib/i18n/dicionario";
import { idiomaDoVisitante } from "@/lib/i18n/idiomaAnonimo";

/**
 * A casca das telas de acesso: login, cadastro, recuperação, MFA, confirmar
 * acesso. O logotipo mora aqui, e não em cada página, para as telas do grupo
 * não divergirem.
 */
export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  // A maioria destas telas roda ANTES do login (não há usuário nenhum), mas
  // duas — `/login/mfa` e, em parte, `/login/recovery` — rodam com uma sessão
  // parcial já criada (primeiro fator verificado, segundo pendente). Onde há
  // sessão, o idioma salvo no perfil vale; sem ela, `IdiomaProvider` já cai no
  // padrão pt-BR sozinho (ver o cabeçalho do provider) — nunca lança.
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const locale = (user?.user_metadata?.locale as string | undefined) ?? null;
  const idioma = await idiomaDoVisitante(locale);
  const t = (texto: string) => traduzir(texto, idioma);

  return (
    <IdiomaProvider locale={locale}>
      <div className="flex min-h-dvh items-center justify-center bg-background p-4 md:p-8">
        <div className="grid w-full max-w-5xl overflow-hidden rounded-xl border border-border bg-surface shadow-md md:grid-cols-2">
          <aside className="estallo-navigation hidden flex-col justify-between gap-12 p-10 md:flex">
            <LogotipoDoProduto nome={DEFAULT_APP_NAME} className="h-12 w-auto self-start" />
            <div>
              <p className="mb-4 text-xs font-semibold tracking-widest text-[#c5c5d7] uppercase">
                {t("Sua operação, conectada")}
              </p>
              <h1 className="es-page-title">
                {t("Mais tempo para vender.")}
                <br />
                {t("Mais clareza para crescer.")}
              </h1>
              <p className="mt-5 text-sm leading-relaxed text-[#c5c5d7]">
                {t(
                  "Atendimento, clientes e próximos passos no mesmo lugar. Sua equipe trabalha com contexto, e cada conversa continua.",
                )}
              </p>
            </div>
            <p className="text-xs text-[#c5c5d7]">
              {t("Tecnologia de empresa grande, no tamanho da sua.")}
            </p>
          </aside>
          <div className="mx-auto w-full max-w-md space-y-6 p-6 md:p-10">
            <div className="flex justify-center md:hidden">
              <LogotipoDoProduto nome={DEFAULT_APP_NAME} className="h-12 w-auto" />
            </div>
            {children}
          </div>
        </div>
      </div>
    </IdiomaProvider>
  );
}
