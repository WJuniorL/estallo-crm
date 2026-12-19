"use client";

import { useMemo, useState } from "react";

import { PontoDaEtiqueta } from "@/components/tags/PontoDaEtiqueta";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { useCamposPersonalizados } from "@/hooks/campos/useCamposPersonalizados";
import { useT } from "@/hooks/i18n/useT";
import type { DefinicaoDeCampo } from "@/lib/campos/definicao";
import {
  SEM_FILTROS,
  modoDoCampo,
  quantosFiltros,
  type FiltrosDeContatos,
} from "@/lib/contacts/filtros";
import { Funnel } from "@/lib/ui/icons";
import { cn } from "@/lib/utils";

export const ORIGENS_DE_CONTATO = [
  { value: "manual", label: "Manual" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "site", label: "Site (landing page)" },
  { value: "nuvemshop", label: "Nuvemshop" },
  { value: "import_csv", label: "Importado (CSV)" },
  // Os dois valores que a atribuição de anúncio grava em `contacts.source`
  // (`PlataformaDeAnuncio` em lib/leads/atribuicao-de-anuncio.ts).
  { value: "meta_ads", label: "Anúncio da Meta" },
  { value: "google_ads", label: "Anúncio do Google" },
] as const;

function alternar(lista: readonly string[], item: string): string[] {
  return lista.includes(item) ? lista.filter((x) => x !== item) : [...lista, item];
}

/**
 * O botão "Filtros" da tela de Contatos e o painel lateral que ele abre. Os filtros
 * valem na hora (como os botões soltos de antes); "Limpar filtros" zera todos.
 */
export function FiltrosDeContatosPainel({
  valor,
  onChange,
  tagsDisponiveis,
}: {
  valor: FiltrosDeContatos;
  onChange: (proximo: FiltrosDeContatos) => void;
  tagsDisponiveis: readonly string[];
}) {
  const t = useT();
  const [aberto, setAberto] = useState(false);
  const definicoes = useCamposPersonalizados("contact");
  const campos = useMemo(
    () =>
      (definicoes.data?.definicoes ?? []).filter(
        (d: DefinicaoDeCampo) => !d.hidden && modoDoCampo(d.type) !== null,
      ),
    [definicoes.data],
  );
  const total = quantosFiltros(valor);
  const set = (parcial: Partial<FiltrosDeContatos>) => onChange({ ...valor, ...parcial });

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        data-testid="contatos-filtros"
        aria-haspopup="dialog"
        onClick={() => setAberto(true)}
      >
        <Funnel size={16} weight="bold" aria-hidden />
        <span>{t("Filtros")}</span>
        {total > 0 && (
          <span className="rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground">
            {total}
          </span>
        )}
      </Button>

      <Sheet open={aberto} onOpenChange={setAberto}>
        <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-md">
          <SheetHeader className="border-b border-border p-4">
            <SheetTitle>{t("Filtros")}</SheetTitle>
            <SheetDescription>{t("Os resultados mudam conforme você escolhe.")}</SheetDescription>
          </SheetHeader>

          <div className="flex-1 space-y-6 overflow-y-auto p-4">
            <section className="space-y-2" aria-labelledby="filtro-tags">
              <h3 id="filtro-tags" className="text-sm font-semibold">{t("Tags")}</h3>
              {tagsDisponiveis.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("Nenhuma tag em uso ainda.")}</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {tagsDisponiveis.map((tag) => {
                    const marcada = valor.tags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        aria-pressed={marcada}
                        onClick={() => {
                          const proximas = alternar(valor.tags, tag);
                          set({ tags: proximas, tagMode: proximas.length > 1 ? valor.tagMode : undefined });
                        }}
                        className={cn(
                          "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-sm transition-colors",
                          marcada
                            ? "border-primary bg-(--ui-selected-bg) text-foreground"
                            : "border-(--ui-control-border) hover:bg-(--ui-hover-bg)",
                        )}
                      >
                        <PontoDaEtiqueta tag={tag} />
                        {tag}
                      </button>
                    );
                  })}
                </div>
              )}
              {/* O E/OU só aparece com DUAS etiquetas: com uma só o parâmetro não muda o resultado. */}
              {valor.tags.length > 1 && (
                <div className="flex gap-2" role="group" aria-label={t("Combinação das tags")}>
                  <Button
                    size="sm"
                    variant={valor.tagMode === "ou" ? "outline" : "default"}
                    aria-pressed={valor.tagMode !== "ou"}
                    onClick={() => set({ tagMode: undefined })}
                  >
                    {t("Todas (E)")}
                  </Button>
                  <Button
                    size="sm"
                    variant={valor.tagMode === "ou" ? "default" : "outline"}
                    aria-pressed={valor.tagMode === "ou"}
                    onClick={() => set({ tagMode: "ou" })}
                  >
                    {t("Qualquer uma (OU)")}
                  </Button>
                </div>
              )}
            </section>

            <section className="space-y-2" aria-labelledby="filtro-origem">
              <h3 id="filtro-origem" className="text-sm font-semibold">{t("Origem")}</h3>
              <div className="flex flex-wrap gap-2">
                {ORIGENS_DE_CONTATO.map((o) => {
                  const marcada = valor.origens.includes(o.value);
                  return (
                    <button
                      key={o.value}
                      type="button"
                      aria-pressed={marcada}
                      onClick={() => set({ origens: alternar(valor.origens, o.value) })}
                      className={cn(
                        "inline-flex h-8 items-center rounded-full border px-3 text-sm transition-colors",
                        marcada
                          ? "border-primary bg-(--ui-selected-bg) text-foreground"
                          : "border-(--ui-control-border) hover:bg-(--ui-hover-bg)",
                      )}
                    >
                      {t(o.label)}
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="space-y-2" aria-labelledby="filtro-ganho">
              <h3 id="filtro-ganho" className="text-sm font-semibold">{t("Última compra")}</h3>
              <p className="text-sm text-muted-foreground">
                {t("Há quantos dias foi o último ganho do contato.")}
              </p>
              <div className="flex items-center gap-2">
                <Label htmlFor="ganho-de" className="shrink-0">{t("De")}</Label>
                <Input
                  id="ganho-de"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={valor.ganhoDe}
                  onChange={(e) => set({ ganhoDe: e.target.value })}
                  className="w-20"
                />
                <Label htmlFor="ganho-ate" className="shrink-0">{t("até")}</Label>
                <Input
                  id="ganho-ate"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={valor.ganhoAte}
                  onChange={(e) => set({ ganhoAte: e.target.value })}
                  className="w-20"
                />
                <span className="text-sm text-muted-foreground">{t("dias")}</span>
              </div>
            </section>

            {campos.length > 0 && (
              <section className="space-y-3" aria-labelledby="filtro-campos">
                <h3 id="filtro-campos" className="text-sm font-semibold">{t("Campos personalizados")}</h3>
                {campos.map((d) => {
                  const atual = valor.campos[d.key] ?? "";
                  const mudar = (v: string) => set({ campos: { ...valor.campos, [d.key]: v } });
                  const opcoes =
                    d.type === "boolean"
                      ? [
                          { value: "true", label: t("Sim") },
                          { value: "false", label: t("Não") },
                        ]
                      : d.type === "select" || d.type === "multiselect"
                        ? d.options
                        : null;
                  return (
                    <div key={d.key} className="space-y-1.5">
                      <Label htmlFor={`campo-${d.key}`}>{d.label}</Label>
                      {opcoes ? (
                        <Combobox
                          id={`campo-${d.key}`}
                          value={atual}
                          onValueChange={mudar}
                          options={[{ value: "", label: t("Qualquer") }, ...opcoes]}
                          placeholder={t("Qualquer")}
                        />
                      ) : (
                        <Input
                          id={`campo-${d.key}`}
                          value={atual}
                          onChange={(e) => mudar(e.target.value)}
                          placeholder={t("Contém…")}
                        />
                      )}
                    </div>
                  );
                })}
              </section>
            )}

            <section className="flex items-center justify-between gap-3">
              <div>
                <Label htmlFor="filtro-pessoais" className="text-sm font-semibold">{t("Só pessoais")}</Label>
                <p className="text-sm text-muted-foreground">
                  {t("Contatos marcados como pessoais, que ficam fora da operação.")}
                </p>
              </div>
              <Switch
                id="filtro-pessoais"
                data-testid="filtro-pessoais"
                checked={valor.soPessoais}
                onCheckedChange={(v) => set({ soPessoais: v })}
              />
            </section>
          </div>

          <SheetFooter className="flex-row justify-between gap-2 border-t border-border p-4">
            <Button
              variant="ghost"
              disabled={total === 0}
              onClick={() => onChange(SEM_FILTROS)}
            >
              {t("Limpar filtros")}
            </Button>
            <Button onClick={() => setAberto(false)}>{t("Ver resultados")}</Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </>
  );
}
