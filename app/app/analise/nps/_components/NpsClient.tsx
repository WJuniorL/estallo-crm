"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";
import type { NpsConfig } from "@/lib/nps/config";
import { classificarNota } from "@/lib/nps/interpretar";

interface Resumo {
  enviadas: number;
  respondidas: number;
  promotores: number;
  neutros: number;
  detratores: number;
  media: number | null;
  nps: number | null;
  por_atendente: {
    user_id: string | null;
    respondidas: number;
    media: number;
    nps: number | null;
  }[];
  por_agente_ia: {
    ai_agent_id: string | null;
    respondidas: number;
    media: number;
    nps: number | null;
  }[];
  ultimas: {
    id: string;
    conversation_id: string;
    nota: number;
    motivo: string | null;
    respondida_em: string;
    tipo_atendimento: "humano" | "ia";
    atendente_user_id: string | null;
    ai_agent_id: string | null;
  }[];
  nomes: { usuarios: Record<string, string | null>; agentes: Record<string, string> };
}

const PERIODOS = ["7", "30", "90"] as const;

function Kpi({ rotulo, valor, apoio }: { rotulo: string; valor: string; apoio?: string }) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-1 p-4">
        <span className="text-xs text-muted-foreground">{rotulo}</span>
        <span className="font-heading text-3xl font-semibold tabular-nums">{valor}</span>
        {apoio ? <span className="text-xs text-muted-foreground">{apoio}</span> : null}
      </CardContent>
    </Card>
  );
}

function Resultado() {
  const t = useT();
  const [dias, setDias] = useState<(typeof PERIODOS)[number]>("30");
  const { data, isLoading, isError } = useQuery({
    queryKey: ["nps", "resumo", dias],
    queryFn: async () =>
      (await apiClient.get<{ data: Resumo }>(`/api/v1/nps/resumo?dias=${dias}`)).data,
    staleTime: 30_000,
  });

  if (isLoading) return <Skeleton className="h-48 w-full" />;
  if (isError || !data)
    return (
      <p className="text-sm text-destructive">
        {t("Não foi possível carregar o resultado do NPS.")}
      </p>
    );

  const taxa = data.enviadas > 0 ? Math.round((100 * data.respondidas) / data.enviadas) : null;
  const nomeDe = (id: string | null) =>
    id ? (data.nomes.usuarios[id] ?? t("Atendente")) : t("Sem atendente");
  const nomeIa = (id: string | null) =>
    id ? (data.nomes.agentes[id] ?? t("Agente de IA")) : t("Agente de IA");

  return (
    <section className="flex flex-col gap-4" aria-label={t("Resultado")}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-heading text-lg font-semibold">{t("Resultado")}</h2>
        <SegmentedControl
          ariaLabel={t("Período")}
          value={dias}
          onValueChange={setDias}
          options={PERIODOS.map((p) => ({ value: p, label: `${p} ${t("dias")}` }))}
        />
      </div>

      {data.respondidas === 0 ? (
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            {data.enviadas === 0
              ? t("Nenhuma pesquisa foi enviada neste período. Ligue o NPS abaixo para começar.")
              : t("Ainda não há respostas neste período.")}
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi
              rotulo={t("NPS")}
              valor={data.nps === null ? "—" : String(data.nps)}
              apoio={t("de -100 a 100")}
            />
            <Kpi rotulo={t("Nota média")} valor={data.media === null ? "—" : String(data.media)} />
            <Kpi
              rotulo={t("Respondidas")}
              valor={String(data.respondidas)}
              apoio={taxa === null ? undefined : `${taxa}% ${t("das enviadas")}`}
            />
            <Kpi
              rotulo={t("Promotores · neutros · detratores")}
              valor={`${data.promotores} · ${data.neutros} · ${data.detratores}`}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">{t("Por atendente")}</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-2 text-sm">
                {data.por_atendente.length === 0 ? (
                  <span className="text-muted-foreground">
                    {t("Sem respostas de atendimento humano.")}
                  </span>
                ) : (
                  data.por_atendente.map((a) => (
                    <div key={a.user_id ?? "sem"} className="flex justify-between gap-3">
                      <span>{nomeDe(a.user_id)}</span>
                      <span className="text-muted-foreground tabular-nums">
                        NPS {a.nps ?? "—"} · {t("média")} {a.media} · {a.respondidas}{" "}
                        {t("respostas")}
                      </span>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">{t("Por agente de IA")}</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-2 text-sm">
                {data.por_agente_ia.length === 0 ? (
                  <span className="text-muted-foreground">
                    {t("Sem respostas de atendimento da IA.")}
                  </span>
                ) : (
                  data.por_agente_ia.map((a) => (
                    <div key={a.ai_agent_id ?? "sem"} className="flex justify-between gap-3">
                      <span>{nomeIa(a.ai_agent_id)}</span>
                      <span className="text-muted-foreground tabular-nums">
                        NPS {a.nps ?? "—"} · {t("média")} {a.media} · {a.respondidas}{" "}
                        {t("respostas")}
                      </span>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-sm">{t("Últimas respostas")}</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col divide-y">
              {data.ultimas.map((u) => (
                <div key={u.id} className="flex items-start justify-between gap-3 py-2 text-sm">
                  <div className="flex min-w-0 flex-col">
                    <span className="font-medium tabular-nums">
                      {u.nota}{" "}
                      <span className="text-xs font-normal text-muted-foreground">
                        {t(
                          classificarNota(u.nota) === "promotor"
                            ? "promotor"
                            : classificarNota(u.nota) === "neutro"
                              ? "neutro"
                              : "detrator",
                        )}
                        {" · "}
                        {u.tipo_atendimento === "humano"
                          ? nomeDe(u.atendente_user_id)
                          : nomeIa(u.ai_agent_id)}
                      </span>
                    </span>
                    {u.motivo ? (
                      <span className="break-words text-muted-foreground">{u.motivo}</span>
                    ) : null}
                  </div>
                  <Link
                    href={`/app/inbox/${u.conversation_id}`}
                    className="shrink-0 text-xs underline"
                  >
                    {t("Abrir conversa")}
                  </Link>
                </div>
              ))}
            </CardContent>
          </Card>
        </>
      )}
    </section>
  );
}

function Campo({
  rotulo,
  ajuda,
  id,
  children,
}: {
  rotulo: string;
  ajuda?: string;
  id?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{rotulo}</Label>
      {children}
      {ajuda ? <span className="text-xs text-muted-foreground">{ajuda}</span> : null}
    </div>
  );
}

function Configuracao() {
  const { data, isLoading } = useQuery({
    queryKey: ["nps", "config"],
    queryFn: async () => (await apiClient.get<{ data: NpsConfig }>("/api/v1/nps/config")).data,
  });
  if (isLoading || !data) return <Skeleton className="h-64 w-full" />;
  return <Formulario inicial={data} />;
}

function Formulario({ inicial }: { inicial: NpsConfig }) {
  const t = useT();
  const qc = useQueryClient();
  const [form, setForm] = useState<NpsConfig>(inicial);

  const salvar = useMutation({
    mutationFn: async (c: NpsConfig) => apiClient.put("/api/v1/nps/config", c),
    onSuccess: () => {
      toast.success(t("Configuração do NPS salva."));
      void qc.invalidateQueries({ queryKey: ["nps"] });
    },
    onError: () => toast.error(t("Não foi possível salvar. Confira os campos.")),
  });

  const set = <K extends keyof NpsConfig>(k: K, v: NpsConfig[K]) => setForm({ ...form, [k]: v });
  const numero = (
    k: "atraso_minutos" | "expira_em_horas" | "intervalo_dias_por_contato" | "motivo_abaixo_de",
  ) => (
    <Input
      id={`nps-${k}`}
      type="number"
      inputMode="numeric"
      value={form[k]}
      onChange={(e) => set(k, Number(e.target.value))}
      className="w-28"
    />
  );

  return (
    <section className="flex flex-col gap-4" aria-label={t("Configurar")}>
      <h2 className="font-heading text-lg font-semibold">{t("Configurar")}</h2>
      <Card>
        <CardContent className="flex flex-col gap-5 p-5">
          <div className="flex items-center justify-between gap-4">
            <div className="flex flex-col">
              <Label htmlFor="nps-ligado">{t("Pesquisa de NPS ligada")}</Label>
              <span className="text-xs text-muted-foreground">
                {t(
                  "Quando a conversa fecha, o cliente recebe a pergunta. Só vale para conversas fechadas depois de ligar.",
                )}
              </span>
            </div>
            <Switch
              id="nps-ligado"
              checked={form.habilitada}
              onCheckedChange={(v) => set("habilitada", v)}
            />
          </div>

          <Campo
            rotulo={t("Quem recebe a pesquisa")}
            ajuda={t("Pelo tipo de atendimento que a conversa teve.")}
          >
            <SegmentedControl
              ariaLabel={t("Quem recebe a pesquisa")}
              value={form.publico}
              onValueChange={(v) => set("publico", v)}
              options={[
                { value: "humano", label: t("Atendimento humano") },
                { value: "ia", label: t("Só a IA") },
                { value: "todos", label: t("Todos") },
              ]}
            />
          </Campo>

          <div className="grid gap-4 sm:grid-cols-3">
            <Campo
              id="nps-atraso_minutos"
              rotulo={t("Enviar depois de (minutos)")}
              ajuda={t("Espera depois que a conversa fecha.")}
            >
              {numero("atraso_minutos")}
            </Campo>
            <Campo
              id="nps-expira_em_horas"
              rotulo={t("Vale por (horas)")}
              ajuda={t("Depois disso a pesquisa expira.")}
            >
              {numero("expira_em_horas")}
            </Campo>
            <Campo
              id="nps-intervalo_dias_por_contato"
              rotulo={t("Intervalo por cliente (dias)")}
              ajuda={t("Conta a partir da resposta. Quem não respondeu é perguntado de novo.")}
            >
              {numero("intervalo_dias_por_contato")}
            </Campo>
          </div>

          <Campo id="nps-texto_pergunta" rotulo={t("Pergunta")}>
            <Textarea
              id="nps-texto_pergunta"
              value={form.texto_pergunta}
              onChange={(e) => set("texto_pergunta", e.target.value)}
              maxLength={500}
              rows={2}
            />
          </Campo>

          <div className="flex items-center justify-between gap-4">
            <Label htmlFor="nps-motivo">{t("Pedir o motivo quando a nota for baixa")}</Label>
            <Switch
              id="nps-motivo"
              checked={form.pedir_motivo}
              onCheckedChange={(v) => set("pedir_motivo", v)}
            />
          </div>
          {form.pedir_motivo ? (
            <>
              <Campo
                id="nps-motivo_abaixo_de"
                rotulo={t("Pedir o motivo quando a nota for menor que")}
                ajuda={t("Também abre um aviso na Central de avisos.")}
              >
                {numero("motivo_abaixo_de")}
              </Campo>
              <Campo id="nps-texto_motivo" rotulo={t("Texto do pedido de motivo")}>
                <Textarea
                  id="nps-texto_motivo"
                  value={form.texto_motivo}
                  onChange={(e) => set("texto_motivo", e.target.value)}
                  maxLength={500}
                  rows={2}
                />
              </Campo>
            </>
          ) : null}

          <div className="flex items-center justify-between gap-4">
            <Label htmlFor="nps-agradecer">{t("Agradecer depois da resposta")}</Label>
            <Switch
              id="nps-agradecer"
              checked={form.agradecer}
              onCheckedChange={(v) => set("agradecer", v)}
            />
          </div>
          {form.agradecer ? (
            <Campo id="nps-texto_agradecimento" rotulo={t("Texto do agradecimento")}>
              <Textarea
                id="nps-texto_agradecimento"
                value={form.texto_agradecimento}
                onChange={(e) => set("texto_agradecimento", e.target.value)}
                maxLength={500}
                rows={2}
              />
            </Campo>
          ) : null}

          <div className="flex items-center justify-between gap-4">
            <div className="flex flex-col">
              <Label htmlFor="nps-expira">{t("Avisar quando a pesquisa expirar")}</Label>
              <span className="text-xs text-muted-foreground">
                {t("Envia uma mensagem de encerramento se o prazo passar sem resposta.")}
              </span>
            </div>
            <Switch
              id="nps-expira"
              checked={form.avisar_ao_expirar}
              onCheckedChange={(v) => set("avisar_ao_expirar", v)}
            />
          </div>
          {form.avisar_ao_expirar ? (
            <Campo id="nps-texto_expiracao" rotulo={t("Texto da mensagem de encerramento")}>
              <Textarea
                id="nps-texto_expiracao"
                value={form.texto_expiracao}
                onChange={(e) => set("texto_expiracao", e.target.value)}
                maxLength={500}
                rows={2}
              />
            </Campo>
          ) : null}

          <div>
            <Button onClick={() => salvar.mutate(form)} disabled={salvar.isPending} carregando={salvar.isPending}>
              {salvar.isPending ? t("Salvando…") : t("Salvar")}
            </Button>
          </div>
        </CardContent>
      </Card>
    </section>
  );
}

export function NpsClient() {
  return (
    <div className="flex flex-col gap-8">
      <Resultado />
      <Configuracao />
    </div>
  );
}
