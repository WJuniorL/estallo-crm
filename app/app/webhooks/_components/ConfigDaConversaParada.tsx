"use client";
import * as React from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useT } from "@/hooks/i18n/useT";
import { configDaConversaParada } from "@/lib/automation/gatilhos-de-tempo";

const UNIDADES = { minutos: 1, horas: 60, dias: 1440 } as const;
type Unidade = keyof typeof UNIDADES;

export interface ConversaParadaNaTela {
  unidade: Unidade;
  depois: string;
  maximo: string;
  pausa: string;
  pausa_base: "ultima_mensagem" | "ultimo_envio";
  segmentos: string;
}

export const CONVERSA_PARADA_PADRAO: ConversaParadaNaTela = {
  unidade: "horas",
  depois: "24",
  maximo: "",
  pausa: "",
  pausa_base: "ultima_mensagem",
  segmentos: "",
};

/** Do que está gravado (minutos) para o formulário, na maior unidade que divide tudo. */
export function conversaParadaParaTela(gravado: unknown): ConversaParadaNaTela {
  const c = configDaConversaParada(gravado);
  if (!c) return CONVERSA_PARADA_PADRAO;
  const valores = [c.minutos, c.maximo_minutos ?? 0, c.pausa_minutos];
  const unidade = (["dias", "horas", "minutos"] as const).find((u) => valores.every((v) => v % UNIDADES[u] === 0))!;
  const texto = (v: number) => (v ? String(v / UNIDADES[unidade]) : "");
  return {
    unidade,
    depois: texto(c.minutos),
    maximo: texto(c.maximo_minutos ?? 0),
    pausa: texto(c.pausa_minutos),
    pausa_base: c.pausa_base,
    segmentos: c.segmentos.join(", "),
  };
}

export function conversaParadaDaTela(tela: ConversaParadaNaTela): Record<string, unknown> {
  const fator = UNIDADES[tela.unidade];
  const minutos = (v: string) => (v.trim() === "" ? null : Math.round(Number(v) * fator));
  return {
    minutos: minutos(tela.depois),
    maximo_minutos: minutos(tela.maximo),
    pausa_minutos: minutos(tela.pausa) ?? 0,
    pausa_base: tela.pausa_base,
    segmentos: tela.segmentos.split(",").map((s) => s.trim()).filter(Boolean),
  };
}

function CampoNumero(props: { id: string; rotulo: string; dica?: string; valor: string; onChange: (v: string) => void }) {
  return (
    <div className="flex-1 basis-40 space-y-1">
      <Label htmlFor={props.id}>{props.rotulo}</Label>
      <Input
        id={props.id}
        type="number"
        inputMode="numeric"
        min={0}
        value={props.valor}
        placeholder={props.dica}
        onChange={(e) => props.onChange(e.target.value)}
      />
    </div>
  );
}

export function ConfigDaConversaParada({
  valor,
  onChange,
}: {
  valor: ConversaParadaNaTela;
  onChange: (valor: ConversaParadaNaTela) => void;
}) {
  const t = useT();
  const mudar = (patch: Partial<ConversaParadaNaTela>) => onChange({ ...valor, ...patch });
  return (
    <div className="space-y-3 rounded-sm border border-border p-3">
      <p className="text-sm text-muted-foreground">
        {t(
          "Dispara quando o cliente fica esse tempo sem escrever, uma vez por silêncio: se ele responder e voltar a sumir, vale de novo. Conversas com uma pessoa da equipe no comando ficam de fora.",
        )}
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <CampoNumero id="conversa-depois" rotulo={t("Sem resposta há")} valor={valor.depois} onChange={(depois) => mudar({ depois })} />
        <div className="flex-1 basis-40 space-y-1">
          <Label>{t("Unidade de tempo")}</Label>
          <Select value={valor.unidade} onValueChange={(u) => mudar({ unidade: u as Unidade })}>
            <SelectTrigger aria-label={t("Unidade de tempo")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="minutos">{t("Minutos")}</SelectItem>
              <SelectItem value="horas">{t("Horas")}</SelectItem>
              <SelectItem value="dias">{t("Dias")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <CampoNumero
          id="conversa-maximo"
          rotulo={t("Ignorar quem está calado há mais de")}
          dica={t("Sem limite")}
          valor={valor.maximo}
          onChange={(maximo) => mudar({ maximo })}
        />
        <CampoNumero
          id="conversa-pausa"
          rotulo={t("Pausa para repetir com a mesma pessoa")}
          dica={t("Sem pausa")}
          valor={valor.pausa}
          onChange={(pausa) => mudar({ pausa })}
        />
      </div>
      {valor.pausa.trim() ? (
        <div className="space-y-1">
          <Label>{t("A pausa conta a partir")}</Label>
          <Select value={valor.pausa_base} onValueChange={(v) => mudar({ pausa_base: v as ConversaParadaNaTela["pausa_base"] })}>
            <SelectTrigger aria-label={t("A pausa conta a partir")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ultima_mensagem">{t("Da última mensagem do cliente")}</SelectItem>
              <SelectItem value="ultimo_envio">{t("Do último disparo da automação")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      ) : null}
      <div className="space-y-1">
        <Label htmlFor="conversa-tags">{t("Só contatos com estas tags (opcional)")}</Label>
        <Input
          id="conversa-tags"
          value={valor.segmentos}
          placeholder={t("Separe por vírgula")}
          onChange={(e) => mudar({ segmentos: e.target.value })}
        />
      </div>
    </div>
  );
}
