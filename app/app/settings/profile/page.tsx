import { requireAuth } from "@/lib/auth/server";
import { traduzir } from "@/lib/i18n/dicionario";
import { normalizarIdioma } from "@/lib/i18n/idiomas";
import { SEM_PREFERENCIA_DE_IDIOMA } from "@/lib/schemas/settings";
import {
  Grupo,
  PaginaDeConfiguracao,
  Painel,
} from "@/components/configuracoes/PaginaDeConfiguracao";
import { ProfileForm } from "./_form";
import { FotoDoPerfil } from "./_foto";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const user = await requireAuth();
  const t = (texto: string) => traduzir(texto, user.idioma);
  return (
    <PaginaDeConfiguracao
      titulo={t("Perfil")}
      descricao={t("Como você aparece para a equipe e para os clientes.")}
    >
      <Grupo titulo={t("Foto")}>
        <Painel>
          <FotoDoPerfil
            nome={user.full_name ?? ""}
            email={user.email}
            fotoInicial={user.avatar_url}
          />
        </Painel>
      </Grupo>
      {/* `user.locale` é a PREFERÊNCIA, que pode estar vazia ("sigo minha empresa"), e
          não `user.idioma`, o que está em uso. Mostrar o efetivo gravaria, em quem
          salvasse sem mexer, uma preferência que a pessoa nunca escolheu. */}
      <ProfileForm
        email={user.email}
        initialFullName={user.full_name}
        initialLocale={user.locale ? normalizarIdioma(user.locale) : SEM_PREFERENCIA_DE_IDIOMA}
        initialTimezone={user.timezone ?? "America/Sao_Paulo"}
      />
    </PaginaDeConfiguracao>
  );
}
