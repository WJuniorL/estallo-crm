"use client";

import { Carregando } from "@/components/carregamento/Carregando";
import Link from "next/link";
import { useState } from "react";

import { EditorDePermissoes } from "@/components/team/EditorDePermissoes";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useT } from "@/hooks/i18n/useT";
import { useTeamMembers } from "@/hooks/team/useTeamMembers";
import { useDepartamentos, usePermissoesDoMembro, useSalvarPermissoesDoMembro } from "@/hooks/team/usePermissoes";
import { rotuloDoPapel } from "@/lib/auth/types";
import { calcularPermissao, type Permissoes } from "@/lib/permissoes/efetiva";

import { useListasDoEditor } from "../../departments/_client";

const SEM = "__sem";

export function PermissoesDaPessoaClient({ userId }: { userId: string }) {
  const t = useT();
  const { data, isLoading, isError } = usePermissoesDoMembro(userId);
  const { data: deps } = useDepartamentos();
  const { data: membros } = useTeamMembers();
  const salvar = useSalvarPermissoesDoMembro(userId);
  const listas = useListasDoEditor();
  const [depId, setDepId] = useState<string | null>(null);
  const [ajuste, setAjuste] = useState<Permissoes>({});

  // Dado novo do servidor redefine o rascunho (ajuste de estado no render, sem efeito em cascata).
  const [base, setBase] = useState<typeof data>(undefined);
  if (data && data !== base) {
    setBase(data);
    setDepId(data.department?.id ?? null);
    setAjuste(data.overrides ?? {});
  }

  const membro = membros?.data?.find((m) => m.user_id === userId);
  const nome = membro?.full_name ?? membro?.email ?? t("Pessoa");

  if (isLoading) return <Carregando rotulo={t("Carregando…")} className="p-6" />;
  if (isError || !data) return <p className="p-6 text-sm text-destructive">{t("Não foi possível carregar as permissões.")}</p>;

  const admin = data.role === "admin";
  const depEscolhido = deps?.find((d) => d.id === depId) ?? null;
  // O que vale quando o campo herda: o departamento escolhido AGORA (antes de salvar) mais o padrão do papel.
  const herdado = calcularPermissao({ papel: data.role, departamento: depEscolhido?.permissions ?? null, ajuste: null });
  const temAjuste = Object.keys(ajuste).length > 0;

  return (
    <div className="flex flex-col gap-6 p-4 sm:p-6">
      <header className="flex flex-col gap-1">
        <p className="text-sm text-muted-foreground">
          <Link href="/app/team" className="underline-offset-4 hover:underline">{t("Equipe")}</Link> › {nome}
        </p>
        <h1 className="es-page-title">{t("Permissões")}</h1>
        <p className="text-sm text-muted-foreground">
          {t("Papel")}: <Badge variant="secondary">{t(rotuloDoPapel(data.role))}</Badge>
        </p>
      </header>

      {admin ? (
        <div className="rounded-md border bg-muted/40 p-4 text-sm">
          {t("Administradores têm acesso total. Departamento e ajustes não se aplicam a quem tem esse papel.")}
        </div>
      ) : null}

      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-medium" id="titulo-departamento">{t("Departamento")}</h2>
        <Select value={depId ?? SEM} onValueChange={(v) => setDepId(v === SEM ? null : v)} disabled={admin}>
          <SelectTrigger className="w-full sm:w-[320px]" aria-labelledby="titulo-departamento">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={SEM}>{t("Nenhum (conforme o papel)")}</SelectItem>
            {(deps ?? []).map((d) => (
              <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">
          <Link href="/app/team/departments" className="underline underline-offset-4">{t("Gerenciar departamentos")}</Link>
        </p>
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-medium">{t("Ajustes desta pessoa")}</h2>
          <Button variant="outline" size="sm" disabled={!temAjuste || admin} onClick={() => setAjuste({})}>
            {t("Restaurar do departamento")}
          </Button>
        </div>
        <EditorDePermissoes
          modo="pessoa"
          valor={ajuste}
          onChange={setAjuste}
          canais={listas.canais}
          funis={listas.funis}
          herdado={herdado}
          desabilitado={admin}
        />
      </section>

      <div className="flex justify-end gap-2">
        <Button variant="ghost" asChild>
          <Link href="/app/team">{t("Voltar")}</Link>
        </Button>
        <Button
          disabled={admin || salvar.isPending} carregando={salvar.isPending}
          onClick={() => salvar.mutate({ department_id: depId, overrides: temAjuste ? ajuste : null })}
        >
          {t("Salvar permissões")}
        </Button>
      </div>
    </div>
  );
}
