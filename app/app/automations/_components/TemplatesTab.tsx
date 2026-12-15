"use client";
import * as React from "react";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Combobox } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { TRIGGER_LABELS } from "@/app/app/webhooks/_components/labels";
import { filtrarOrdenado } from "@/lib/busca/busca-tolerante";
import { useT } from "@/hooks/i18n/useT";
import { BIBLIOTECA_DE_MODELOS, type CategoriaDeModelo } from "./templates";

const CATEGORIAS: CategoriaDeModelo[] = ["Vendas", "Atendimento", "Produtividade", "Relacionamento", "Clínica"];
const ROTULO_DA_CATEGORIA: Record<CategoriaDeModelo, string> = {
  Vendas: "Vendas",
  Atendimento: "Atendimento",
  Produtividade: "Produtividade",
  Relacionamento: "Relacionamento",
  Clínica: "Clínica",
};

export function TemplatesTab() {
  const t = useT();
  const [busca, setBusca] = React.useState("");
  const [categoria, setCategoria] = React.useState("todas");

  const visiveis = filtrarOrdenado(
    BIBLIOTECA_DE_MODELOS.filter((m) => categoria === "todas" || m.categoria === categoria).map((m) => ({
      value: m.id,
      label: t(m.titulo),
      sinonimos: `${t(m.descricao)} ${t(m.categoria)}`,
      m,
    })),
    busca,
  ).map((o) => o.m);

  return (
    <div className="space-y-4 pt-4">
      <div>
        <h2 className="text-lg font-semibold text-text">{t("Biblioteca de templates")}</h2>
        <p className="text-sm text-muted-foreground">
          {t("Escolha uma regra pronta e personalize para o seu processo. Nada é salvo até você salvar.")}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Input
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder={t("Buscar template…")}
          aria-label={t("Buscar template")}
          className="w-full sm:max-w-xs"
        />
        <div className="w-full sm:w-52">
          <Combobox
            aria-label={t("Categoria")}
            value={categoria}
            onValueChange={setCategoria}
            placeholder={t("Categoria")}
            options={[
              { value: "todas", label: t("Todas as categorias") },
              ...CATEGORIAS.map((c) => ({ value: c, label: t(ROTULO_DA_CATEGORIA[c]) })),
            ]}
          />
        </div>
      </div>
      {visiveis.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("Nenhum template encontrado.")}</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {visiveis.map((m) => (
            <Card key={m.id}>
              <CardHeader className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-base">{t(m.titulo)}</CardTitle>
                  <Badge variant="neutral">{t(m.categoria)}</Badge>
                </div>
                <p className="text-sm text-muted-foreground">{t(m.descricao)}</p>
                <p className="text-xs text-muted-foreground">
                  {t(TRIGGER_LABELS[m.modelo.trigger_event])} · {m.modelo.actions.length}{" "}
                  {m.modelo.actions.length === 1 ? t("passo") : t("passos")}
                </p>
              </CardHeader>
              <CardContent>
                <Button asChild variant="secondary" size="sm">
                  <Link href={`/app/automations/new?modelo=${m.id}`}>{t("Usar template")}</Link>
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
