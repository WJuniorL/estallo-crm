"use client";

import { useState, type ReactNode } from "react";

import { FormularioPublico } from "@/components/forms/FormularioPublico";
import { Badge } from "@/components/ui/badge";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useT } from "@/hooks/i18n/useT";
import { paraPublico, type FormularioInput } from "@/lib/forms/definicao";
import { cn } from "@/lib/utils";

/** Prévia à esquerda, edição à direita. No celular, uma de cada vez. */
export function ComPrevia({
  form,
  logoUrl,
  children,
}: {
  form: FormularioInput;
  logoUrl: string | null;
  children: ReactNode;
}) {
  const t = useT();
  const [vista, setVista] = useState<"editar" | "previa">("editar");
  return (
    <div className="pt-2">
      <SegmentedControl
        ariaLabel={t("O que mostrar")}
        className="mb-4 lg:hidden"
        value={vista}
        onValueChange={setVista}
        options={[
          { value: "editar", label: t("Editar") },
          { value: "previa", label: t("Prévia") },
        ]}
      />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <section
          aria-label={t("Como o formulário aparece")}
          className={cn("overflow-hidden rounded-[14px] border bg-surface-elevated lg:sticky lg:top-0 lg:block", vista === "editar" && "hidden")}
        >
          <div className="flex items-center justify-between gap-2 border-b bg-card px-4 py-2.5 text-[13px] font-medium text-muted-foreground">
            {t("Como o formulário aparece")}
            <Badge variant="neutral">{t("Prévia")}</Badge>
          </div>
          <div className="max-h-[75dvh] overflow-y-auto p-4 sm:p-6">
            <div inert data-testid="previa-do-formulario">
              <FormularioPublico dados={paraPublico({ token: "previa", fields: form.fields, config: form.config }, logoUrl)} />
            </div>
          </div>
        </section>
        <div className={cn("min-w-0 lg:block", vista === "previa" && "hidden")}>{children}</div>
      </div>
    </div>
  );
}
