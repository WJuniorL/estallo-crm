"use client";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Grupo, Linha, Painel, Salvar } from "@/components/configuracoes/PaginaDeConfiguracao";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { updateProfile } from "@/app/actions/settings/updateProfile";
import { useT } from "@/hooks/i18n/useT";
import { IDIOMAS_VISIVEIS } from "@/lib/i18n/registro";
import { profileSchema, SEM_PREFERENCIA_DE_IDIOMA, type Locale } from "@/lib/schemas/settings";
import { FUSOS_OFERECIDOS } from "@/lib/tempo/fusos";

interface Props {
  email: string;
  initialFullName: string | null;
  initialLocale: Locale | typeof SEM_PREFERENCIA_DE_IDIOMA;
  initialTimezone: string;
}

export function ProfileForm({ email, initialFullName, initialLocale, initialTimezone }: Props) {
  const t = useT();
  const [fullName, setFullName] = useState(initialFullName ?? "");
  const [locale, setLocale] = useState<Locale | typeof SEM_PREFERENCIA_DE_IDIOMA>(initialLocale);
  const [timezone, setTimezone] = useState(initialTimezone);
  const atual = JSON.stringify([fullName, locale, timezone]);
  const [salvo, setSalvo] = useState(atual);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = profileSchema.safeParse({
      full_name: fullName || null,
      locale,
      timezone,
    });
    if (!parsed.success) {
      toast.error(t("Dados inválidos."));
      return;
    }
    startTransition(async () => {
      const r = await updateProfile(parsed.data);
      if (r.ok) {
        setSalvo(atual);
        toast.success(t("Perfil atualizado."));
      } else toast.error(`${t("Erro")}: ${r.error}`);
    });
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-8">
      <Grupo titulo={t("Dados pessoais")}>
        <Painel>
          <Linha
            titulo={t("Nome completo")}
            ajuda={t("Como a equipe vê você nas conversas e nos cards.")}
            para="full_name"
          >
            <Input
              id="full_name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              maxLength={120}
            />
          </Linha>
          <Linha
            titulo={t("E-mail")}
            ajuda={t("É o seu login. A troca ainda não está disponível.")}
            para="email"
          >
            <Input id="email" value={email} disabled />
          </Linha>
        </Painel>
      </Grupo>
      <Grupo titulo={t("Idioma e fuso horário")} descricao={t("Valem só para você.")}>
        <Painel>
          <Linha titulo={t("Idioma")} para="locale">
            <Select value={locale} onValueChange={(v) => setLocale(v as Locale)}>
              <SelectTrigger id="locale">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={SEM_PREFERENCIA_DE_IDIOMA}>
                  {t("Seguir o idioma da empresa")}
                </SelectItem>
                {/* A lista vem do registro, e só com o que o nível deixa
                    aparecer. Oferecer um idioma que não muda a tela é prometer
                    o que ela não cumpre — `en-US` saiu por isso, e um idioma
                    em construção fica fora pela mesma razão. */}
                {IDIOMAS_VISIVEIS.map(({ codigo, nomeNativo }) => (
                  <SelectItem key={codigo} value={codigo}>
                    {nomeNativo}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Linha>
          <Linha titulo={t("Fuso horário")} para="timezone">
            <Select value={timezone} onValueChange={setTimezone}>
              <SelectTrigger id="timezone">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {FUSOS_OFERECIDOS.map((f) => (
                  <SelectItem key={f.codigo} value={f.codigo}>
                    {t(f.rotulo)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Linha>
        </Painel>
      </Grupo>
      <Salvar salvando={isPending} sujo={atual !== salvo} />
    </form>
  );
}
