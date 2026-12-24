"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";

import { atualizarInterfaceDaEmpresa } from "@/app/actions/settings/atualizarInterfaceDaEmpresa";
import { Grupo, Painel } from "@/components/configuracoes/PaginaDeConfiguracao";
import { Button } from "@/components/ui/button";
import { InterfaceEditor } from "@/components/team/InterfaceEditor";
import { useT } from "@/hooks/i18n/useT";
import type { Role } from "@/lib/auth/types";
import { lerInterface, type InterfaceSettings } from "@/lib/navigation/interface";

interface Props {
  /** O que está gravado hoje em `organizations.interface_settings`. */
  initial: unknown;
  /** Papel de quem edita: limita as opções ao que este papel enxerga. */
  role: Role;
}

/**
 * Editor do menu lateral da EMPRESA (issue #1341), em Configurações → Empresa.
 * Reusa o mesmo editor da escolha por vínculo de propósito: é a mesma pergunta
 * num nível acima, e duas telas com a mesma semântica divergem com o tempo.
 */
export function InterfaceDaEmpresaForm({ initial, role }: Props) {
  const t = useT();
  const [value, setValue] = useState<InterfaceSettings>(() => lerInterface(initial).settings);
  const [isPending, startTransition] = useTransition();

  function salvar() {
    startTransition(async () => {
      const resultado = await atualizarInterfaceDaEmpresa(value);
      if (resultado.ok) {
        toast.success(t("Menu lateral da empresa salvo."));
        return;
      }
      toast.error(t("Não foi possível salvar o menu da empresa."));
    });
  }

  return (
    <Grupo
      titulo={t("Menu lateral")}
      descricao={t("Escolha as áreas que esta empresa mostra. Em Equipe, cada pessoa pode ter menos áreas que isto, nunca mais; as áreas essenciais aparecem sempre. As permissões não mudam: o que o papel permite continua acessível por link, aviso e busca.")}
    >
      <Painel className="p-5">
        <InterfaceEditor value={value} onChange={setValue} role={role} disabled={isPending} />
      </Painel>
      <div className="mt-5 flex justify-end">
        <Button
          type="button"
          disabled={isPending}
          carregando={isPending}
          onClick={salvar}
          className="w-full sm:w-auto"
        >
          {t("Aplicar interface")}
        </Button>
      </div>
    </Grupo>
  );
}
