"use client";

import { DragDropContext, Draggable, Droppable, type DropResult } from "@hello-pangea/dnd";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Switch } from "@/components/ui/switch";
import { useCamposPersonalizados } from "@/hooks/campos/useCamposPersonalizados";
import { useT } from "@/hooks/i18n/useT";
import type { DefinicaoDeCampo } from "@/lib/campos/definicao";
import {
  campoNovo,
  comChavesFinais,
  INFO_DO_TIPO,
  MAX_CAMPOS_DO_FORM,
  NOME_DO_DESTINO,
  TEM_OPCOES,
  TIPOS_DE_CAMPO,
  type CampoDoForm,
  type DestinoDoCampo,
  type TipoDeCampoDoForm,
} from "@/lib/forms/definicao";
import { ArrowRight, CaretDown, CaretUp, DotsSixVertical, Plus, Trash, X } from "@/lib/ui/icons";
import { cn } from "@/lib/utils";

import { MensagemDeErro } from "./AbaDestino";
import { ComPrevia } from "./ComPrevia";
import type { PropsDaAba } from "./EditorDoFormulario";

/** Tipo do campo personalizado → tipo da pergunta. Só os que mudam o que a pessoa preenche. */
const TIPO_PELO_CADASTRO: Partial<Record<DefinicaoDeCampo["type"], TipoDeCampoDoForm>> = {
  number: "number",
  currency: "currency",
  select: "select",
  multiselect: "select",
  boolean: "checkbox",
};
const PERSONALIZADO = "personalizado";

export function AbaCampos({
  form,
  mudar,
  erro,
  logoUrl,
  chavesGravadas,
  aberto,
  setAberto,
  aoContinuar,
}: PropsDaAba & {
  logoUrl: string | null;
  chavesGravadas: ReadonlySet<string>;
  /** Chave do campo aberto. Mora no editor para o Salvar abrir o campo que tem o erro. */
  aberto: string | null;
  setAberto: (chave: string | null) => void;
  aoContinuar: () => void;
}) {
  const t = useT();
  const { fields } = form;
  const [escolhendo, setEscolhendo] = useState(false);
  const { data: cadastro } = useCamposPersonalizados();
  const cheio = fields.length >= MAX_CAMPOS_DO_FORM;

  const trocar = (novos: CampoDoForm[]) => mudar({ fields: novos });
  const mudarCampo = (i: number, parte: Partial<CampoDoForm>) =>
    trocar(fields.map((c, j) => (j === i ? { ...c, ...parte } : c)));
  function mover(de: number, para: number) {
    if (para < 0 || para >= fields.length || de === para) return;
    const novos = [...fields];
    novos.splice(para, 0, ...novos.splice(de, 1));
    trocar(novos);
  }
  function adicionar(tipo: TipoDeCampoDoForm) {
    const campo = campoNovo(tipo, fields);
    trocar([...fields, campo]);
    setAberto(campo.key);
    setEscolhendo(false);
  }

  return (
    <ComPrevia form={form} logoUrl={logoUrl}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="font-display text-base font-semibold">{t("Campos do formulário")}</h2>
        <span className="text-[13px] text-muted-foreground">{t("Arraste para reordenar")}</span>
      </div>
      {erro("fields") && (
        <p role="alert" className="mb-3 rounded-lg bg-error-bg p-3 text-sm text-error-fg">
          {erro("fields")}
        </p>
      )}
      <DragDropContext onDragEnd={({ source, destination }: DropResult) => destination && mover(source.index, destination.index)}>
        <Droppable droppableId="campos">
          {(lista) => (
            <ol ref={lista.innerRef} {...lista.droppableProps} className="flex flex-col">
              {fields.map((campo, i) => (
                <Draggable key={campo.key} draggableId={campo.key} index={i}>
                  {(arrasto, estado) => (
                    <li
                      ref={arrasto.innerRef}
                      {...arrasto.draggableProps}
                      data-testid="campo-do-formulario"
                      className={cn(
                        "mb-3 rounded-[14px] border bg-card",
                        aberto === campo.key && "border-(--color-interaction-border)",
                        temErro(erro, i) && "border-error",
                        estado.isDragging && "shadow-lg",
                      )}
                    >
                      <div className="flex items-center gap-2 p-3">
                        <span
                          {...arrasto.dragHandleProps}
                          aria-label={`${t("Arrastar")} ${campo.label}`}
                          className="grid size-8 shrink-0 cursor-grab place-items-center rounded-md text-muted-foreground hover:bg-muted"
                        >
                          <DotsSixVertical size={18} aria-hidden />
                        </span>
                        <button
                          type="button"
                          aria-expanded={aberto === campo.key}
                          onClick={() => setAberto(aberto === campo.key ? null : campo.key)}
                          className="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-left"
                        >
                          <span className="grid size-7 shrink-0 place-items-center rounded-md bg-muted text-[13px] font-semibold text-muted-foreground tabular-nums">
                            {i + 1}
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-semibold">{campo.label || t("Campo sem texto")}</span>
                            <span className="mt-0.5 flex flex-wrap gap-1">
                              <Badge variant="neutral">{t(INFO_DO_TIPO[campo.type].nome)}</Badge>
                              {campo.required && <Badge variant="warning">{t("Obrigatório")}</Badge>}
                            </span>
                          </span>
                        </button>
                        <Button type="button" variant="ghost" size="icon" className="w-9 lg:w-8" disabled={i === 0} aria-label={`${t("Subir")} ${campo.label}`} onClick={() => mover(i, i - 1)}>
                          <CaretUp />
                        </Button>
                        <Button type="button" variant="ghost" size="icon" className="w-9 lg:w-8" disabled={i === fields.length - 1} aria-label={`${t("Descer")} ${campo.label}`} onClick={() => mover(i, i + 1)}>
                          <CaretDown />
                        </Button>
                        <Button type="button" variant="ghost" size="icon" className="w-9 lg:w-8" aria-label={`${t("Remover")} ${campo.label}`} onClick={() => trocar(fields.filter((_, j) => j !== i))}>
                          <Trash />
                        </Button>
                      </div>
                      {aberto === campo.key && (
                        <CampoAberto
                          campo={campo}
                          chave={comChavesFinais(fields, chavesGravadas)[i]!.key}
                          indice={i}
                          erro={erro}
                          semFunil={!form.pipeline_id}
                          cadastro={cadastro?.definicoes ?? []}
                          mudar={(parte) => mudarCampo(i, parte)}
                        />
                      )}
                    </li>
                  )}
                </Draggable>
              ))}
              {lista.placeholder}
            </ol>
          )}
        </Droppable>
      </DragDropContext>

      {escolhendo ? (
        <div className="rounded-[14px] border bg-card p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold">{t("Adicionar campo")}</h3>
            <Button type="button" variant="ghost" size="icon" aria-label={t("Fechar")} onClick={() => setEscolhendo(false)}>
              <X />
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            {TIPOS_DE_CAMPO.map((tipo) => (
              <Button key={tipo} type="button" variant="secondary" size="sm" onClick={() => adicionar(tipo)}>
                <Plus /> {t(INFO_DO_TIPO[tipo].nome)}
              </Button>
            ))}
          </div>
        </div>
      ) : (
        <Button type="button" variant="outline" className="w-full border-dashed" disabled={cheio} onClick={() => setEscolhendo(true)}>
          <Plus /> {cheio ? t("O formulário pode ter até 40 campos.") : t("Adicionar campo")}
        </Button>
      )}
      <div className="mt-6 flex justify-end">
        <Button type="button" variant="secondary" onClick={aoContinuar}>
          {t("Continuar para Aparência")} <ArrowRight />
        </Button>
      </div>
    </ComPrevia>
  );
}

const temErro = (erro: PropsDaAba["erro"], i: number) =>
  ["label", "key", "placeholder", "destino", "campo", "options", "valor"].some((p) => erro("fields", i, p));

function CampoAberto({
  campo,
  chave,
  indice,
  erro,
  semFunil,
  cadastro,
  mudar,
}: {
  campo: CampoDoForm;
  chave: string;
  indice: number;
  erro: PropsDaAba["erro"];
  semFunil: boolean;
  cadastro: DefinicaoDeCampo[];
  mudar: (parte: Partial<CampoDoForm>) => void;
}) {
  const t = useT();
  const id = `campo-${campo.key}`;
  const personalizado = campo.destino === "campo_contato" || campo.destino === "campo_lead";
  const { destinos } = INFO_DO_TIPO[campo.type];
  const aceitaPersonalizado = destinos.includes("campo_contato");
  const erroDoRotulo = erro("fields", indice, "label") ?? erro("fields", indice, "key");
  const erroDoDestino = erro("fields", indice, "destino");
  const erroDaOpcao =
    erro("fields", indice, "options") ??
    campo.options.map((_, i) => erro("fields", indice, "options", i)).find(Boolean);

  function trocarTipo(type: TipoDeCampoDoForm) {
    const antes = INFO_DO_TIPO[campo.type];
    const depois = INFO_DO_TIPO[type];
    mudar({
      type,
      placeholder: campo.placeholder === antes.exemplo ? depois.exemplo : campo.placeholder,
      destino: depois.destinos.includes(campo.destino) ? campo.destino : depois.destinos[0]!,
      campo: depois.destinos.includes(campo.destino) ? campo.campo : null,
      options: TEM_OPCOES.has(type) ? (campo.options.length ? campo.options : campoNovo(type).options) : [],
      required: type === "hidden" ? false : campo.required,
    });
  }

  /** A pergunta acompanha o cadastro: lista traz as opções dele, número só aceita número. */
  function vincular(chaveDoCampo: string) {
    const def = cadastro.find((d) => d.key === chaveDoCampo && d.entity === (campo.destino === "campo_lead" ? "lead" : "contact"));
    const tipo = def && campo.type !== "hidden" ? TIPO_PELO_CADASTRO[def.type] : undefined;
    const lista = def && def.options.length > 0;
    mudar({
      campo: chaveDoCampo,
      ...(tipo && !(lista && TEM_OPCOES.has(campo.type)) ? { type: tipo } : {}),
      ...(lista && campo.type !== "hidden" ? { options: def.options.map((o) => o.label) } : {}),
    });
  }

  return (
    <div className="grid gap-4 border-t p-4 sm:grid-cols-2">
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-rotulo`}>{t("Texto exibido (rótulo)")}</Label>
        <Input id={`${id}-rotulo`} value={campo.label} maxLength={120} aria-invalid={erroDoRotulo ? true : undefined} onChange={(e) => mudar({ label: e.target.value })} />
        <MensagemDeErro>{erroDoRotulo}</MensagemDeErro>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-tipo`}>{t("Tipo do campo no formulário")}</Label>
        <Combobox
          id={`${id}-tipo`}
          value={campo.type}
          placeholder={t("Escolha o tipo")}
          options={TIPOS_DE_CAMPO.map((tipo) => ({ value: tipo, label: t(INFO_DO_TIPO[tipo].nome) }))}
          onValueChange={(v) => trocarTipo(v as TipoDeCampoDoForm)}
        />
      </div>
      {campo.type === "hidden" ? (
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-valor`}>{t("Valor padrão")}</Label>
          <Input id={`${id}-valor`} value={campo.valor} maxLength={500} onChange={(e) => mudar({ valor: e.target.value })} />
          <p className="text-[13px] text-muted-foreground">
            {t("O visitante não vê este campo. Para mudar o valor pelo link, acrescente")}{" "}
            <code className="font-mono text-xs">?{chave}=valor</code>
          </p>
        </div>
      ) : (
        !["checkbox", "radio", "nps", "birthdate", "phone"].includes(campo.type) && (
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-exemplo`}>{t("Texto de exemplo (placeholder)")}</Label>
            <Input id={`${id}-exemplo`} value={campo.placeholder} maxLength={120} onChange={(e) => mudar({ placeholder: e.target.value })} />
          </div>
        )
      )}
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-destino`}>{t("Destino no CRM")}</Label>
        <Combobox
          id={`${id}-destino`}
          value={personalizado ? PERSONALIZADO : campo.destino}
          placeholder={t("Escolha o destino")}
          aria-invalid={!!erroDoDestino}
          options={[
            ...destinos.filter((d) => d !== "campo_contato" && d !== "campo_lead").map((d) => ({ value: d as string, label: t(NOME_DO_DESTINO[d]) })),
            ...(aceitaPersonalizado ? [{ value: PERSONALIZADO, label: t("Campo personalizado") }] : []),
          ]}
          onValueChange={(v) => mudar({ destino: v === PERSONALIZADO ? "campo_contato" : (v as DestinoDoCampo), campo: null })}
        />
        <MensagemDeErro>{erroDoDestino}</MensagemDeErro>
      </div>

      {personalizado && (
        <div className="space-y-3 rounded-lg border p-4 sm:col-span-2">
          <p className="text-sm font-semibold">{t("Vincular a um campo personalizado do CRM")}</p>
          <SegmentedControl
            ariaLabel={t("Salvar em")}
            value={campo.destino as "campo_contato" | "campo_lead"}
            onValueChange={(destino) => mudar({ destino, campo: null })}
            options={[
              { value: "campo_contato", label: t("Contato") },
              { value: "campo_lead", label: t("Lead"), disabled: semFunil, title: semFunil ? t("Escolha um funil na aba Destino para salvar no lead.") : undefined },
            ]}
          />
          <Combobox
            aria-label={t("Campo personalizado")}
            value={campo.campo ?? ""}
            placeholder={t("Selecione um campo...")}
            emptyText={t("Nenhum campo personalizado. Crie em Configurações › Campos personalizados.")}
            aria-invalid={!!erro("fields", indice, "campo")}
            options={cadastro
              .filter((d) => d.entity === (campo.destino === "campo_lead" ? "lead" : "contact") && (!d.hidden || d.key === campo.campo))
              .map((d) => ({ value: d.key, label: d.label }))}
            onValueChange={vincular}
          />
          <MensagemDeErro>{erro("fields", indice, "campo")}</MensagemDeErro>
        </div>
      )}

      {TEM_OPCOES.has(campo.type) && (
        <fieldset className="space-y-2 sm:col-span-2">
          <legend className="mb-1.5 text-sm font-medium">{t("Opções")}</legend>
          {campo.options.map((opcao, i) => (
            <div key={i} className="flex gap-2">
              <Input
                value={opcao}
                maxLength={100}
                aria-label={`${t("Opção")} ${i + 1}`}
                aria-invalid={erro("fields", indice, "options", i) ? true : undefined}
                onChange={(e) => mudar({ options: campo.options.map((o, j) => (j === i ? e.target.value : o)) })}
              />
              <Button type="button" variant="ghost" size="icon" aria-label={`${t("Remover opção")} ${i + 1}`} onClick={() => mudar({ options: campo.options.filter((_, j) => j !== i) })}>
                <X />
              </Button>
            </div>
          ))}
          <MensagemDeErro>{erroDaOpcao}</MensagemDeErro>
          <Button type="button" variant="secondary" size="sm" disabled={campo.options.length >= 50} onClick={() => mudar({ options: [...campo.options, ""] })}>
            <Plus /> {t("Adicionar opção")}
          </Button>
        </fieldset>
      )}

      {campo.type !== "hidden" && (
        <div className="flex items-center gap-3 sm:col-span-2">
          <Switch id={`${id}-obrigatorio`} checked={campo.required} onCheckedChange={(v) => mudar({ required: v })} />
          <Label htmlFor={`${id}-obrigatorio`}>{t("Campo obrigatório")}</Label>
        </div>
      )}
    </div>
  );
}
