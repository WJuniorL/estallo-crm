"use client";

import { PaginaDeConfiguracao } from "@/components/configuracoes/PaginaDeConfiguracao";
import { Carregando } from "@/components/carregamento/Carregando";
import Link from "next/link";
import { Combobox } from "@/components/ui/combobox";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useTagDeIdioma } from "@/hooks/i18n/useLocaleDeData";
import { useT } from "@/hooks/i18n/useT";

interface Caso {
  id: string;
  router_id: string;
  conversation_id: string | null;
  context_message_count: number;
  intent_tradicional: string | null;
  intent_final: string | null;
  agent_id_final: string | null;
  agent_id_esperado: string | null;
  revisao: string | null;
  custo_tradicional_cents?: number | null;
  custo_incompleto: boolean;
  tempo_total_ms: number;
  created_at: string;
}

interface Resultado {
  casos: Caso[];
  roteadores: Array<{ id: string; name: string }>;
  membros: Array<{ router_id: string; agent_id: string; intent_name: string }>;
  pode_revisar: boolean;
  resumo: {
    total: number;
    limite_amostra: number;
    periodo_dias: number;
    custo_total_cents?: number;
    custos_incompletos?: number;
    mediana_ms: number | null;
    p95_ms: number | null;
    revisados: number;
    corretos_revisados: number;
  };
}

const dinheiro = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 6,
});

export function RoteamentoResultados() {
  const t = useT();
  const idioma = useTagDeIdioma();
  const [dias, setDias] = useState("30");
  const [routerId, setRouterId] = useState("");
  const [contexto, setContexto] = useState("");
  const [dados, setDados] = useState<Resultado | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    const q = new URLSearchParams({ dias });
    if (routerId) q.set("router_id", routerId);
    if (contexto !== "") q.set("contexto", contexto);
    try {
      const r = await fetch(`/api/v1/ai/routing-results?${q}`);
      const j = (await r.json()) as { data?: Resultado; error?: { message?: string } };
      if (!r.ok || !j.data)
        throw new Error(j.error?.message ?? t("Não foi possível carregar o roteamento."));
      setDados(j.data);
      setErro(null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : t("Não foi possível carregar o roteamento."));
    }
  }, [dias, routerId, contexto, t]);

  useEffect(() => {
    const id = window.setTimeout(() => void carregar(), 0);
    return () => window.clearTimeout(id);
  }, [carregar]);

  async function revisar(
    caso: Caso,
    revisao: "correto" | "incorreto" | null,
    esperado: string | null,
  ) {
    setSalvando(caso.id);
    try {
      const r = await fetch(`/api/v1/ai/routing-results/${caso.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ revisao, agent_id_esperado: esperado }),
      });
      const j = (await r.json()) as { error?: { message?: string } };
      if (!r.ok) throw new Error(j.error?.message ?? t("Não foi possível salvar a revisão."));
      await carregar();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("Não foi possível salvar a revisão."));
    } finally {
      setSalvando(null);
    }
  }

  const r = dados?.resumo;
  const routers = dados?.roteadores ?? [];
  const porcentagem = (a: number, b: number) =>
    b ? `${Math.round((100 * a) / b)}% (${a}/${b})` : t("Sem revisões");
  return (
    <PaginaDeConfiguracao
      titulo={t("Resultados do roteamento")}
      descricao={t("Revise decisões reais do roteador: qual agente atendeu e em quanto tempo.")}
    >
      <div className="space-y-5" data-testid="resultados-roteamento">
        <div className="flex gap-3 text-sm">
          <Link href="/app/ai/runs" className="underline">
            {t("Execuções")}
          </Link>
          <span aria-current="page" className="font-medium">
            {t("Roteamento")}
          </span>
        </div>
        <Card className="grid gap-3 p-4 sm:grid-cols-3">
          <label className="text-xs">
            {t("Período")}
            <Combobox
              aria-label={t("Período")}
              className="mt-1"
              value={dias}
              onValueChange={setDias}
              placeholder={t("Período")}
              options={[7, 30, 90].map((n) => ({ value: String(n), label: `${n} ${t("dias")}` }))}
            />
          </label>
          <label className="text-xs">
            {t("Roteador")}
            <Combobox
              aria-label={t("Roteador")}
              className="mt-1"
              value={routerId}
              onValueChange={setRouterId}
              placeholder={t("Todos")}
              options={[
                { value: "", label: t("Todos") },
                ...routers.map((router) => ({ value: router.id, label: router.name })),
              ]}
            />
          </label>
          <div>
            <Label htmlFor="filtro-contexto" className="text-xs">
              {t("Mensagens anteriores")}
            </Label>
            <Input
              id="filtro-contexto"
              type="number"
              min={0}
              max={16}
              value={contexto}
              onChange={(e) => setContexto(e.target.value)}
              placeholder={t("Todas")}
              className="mt-1"
            />
          </div>
        </Card>
        {erro && (
          <Card className="p-4 text-sm text-destructive">
            {erro}{" "}
            <Button size="sm" variant="outline" onClick={() => void carregar()}>
              {t("Tentar de novo")}
            </Button>
          </Card>
        )}
        {!dados && !erro && <Carregando rotulo={t("Carregando…")} />}
        {r && (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              <Card className="p-4">
                <p className="text-xs text-muted-foreground">{t("Decisões examinadas")}</p>
                <p className="text-xl font-semibold">{r.total}</p>
                <p className="text-xs text-muted-foreground">
                  {t("Até 500 casos recentes pelos filtros.")}
                </p>
              </Card>
              {r.custo_total_cents !== undefined && (
                <Card className="p-4">
                  <p className="text-xs text-muted-foreground">{t("Custo conhecido")}</p>
                  <p className="text-xl font-semibold">
                    {dinheiro.format(r.custo_total_cents / 100)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {r.custos_incompletos
                      ? `${r.custos_incompletos} ${t("casos sem preço completo")}`
                      : t("Todos os casos com preço")}
                  </p>
                </Card>
              )}
              <Card className="p-4">
                <p className="text-xs text-muted-foreground">{t("Tempo total do roteamento")}</p>
                <p className="text-xl font-semibold">{r.mediana_ms ?? "—"} ms</p>
                <p className="text-xs text-muted-foreground">p95: {r.p95_ms ?? "—"} ms</p>
              </Card>
            </div>
            <Card className="space-y-1 p-4 text-sm">
              <p>
                {t("Acerto revisado por pessoa")}:{" "}
                <strong>{porcentagem(r.corretos_revisados, r.revisados)}</strong>
              </p>
            </Card>
          </>
        )}
        {dados &&
          (dados.casos.length ? (
            <div className="space-y-2">
              {dados.casos.map((c) => (
                <Card
                  key={c.id}
                  className="space-y-2 p-4 text-sm"
                  data-testid={`roteamento-${c.id}`}
                >
                  <div className="flex flex-wrap justify-between gap-2">
                    <strong>{c.intent_final ?? t("Sem intenção")}</strong>
                    <span className="text-xs text-muted-foreground">
                      {new Date(c.created_at).toLocaleString(idioma)} · {c.tempo_total_ms} ms
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {t("Janela de histórico")}: {c.context_message_count} ·{" "}
                    {t("Intenção classificada")}: {c.intent_tradicional ?? "—"}
                  </p>
                  {c.custo_tradicional_cents !== undefined && (
                    <p className="text-xs text-muted-foreground">
                      {t("Custo")}:{" "}
                      {c.custo_tradicional_cents === null
                        ? "—"
                        : dinheiro.format(c.custo_tradicional_cents / 100)}
                      {c.custo_incompleto ? ` · ${t("custo incompleto")}` : ""}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    {c.conversation_id && (
                      <Link
                        className="text-xs underline"
                        href={`/app/inbox?id=${c.conversation_id}`}
                      >
                        {t("Abrir conversa")}
                      </Link>
                    )}
                    {dados.pode_revisar && (
                      <>
                        <label className="text-xs" htmlFor={`revisao-${c.id}`}>
                          {t("Revisão")}
                        </label>
                        <Combobox
                          id={`revisao-${c.id}`}
                          className="h-8 w-40 text-xs"
                          value={c.revisao ?? ""}
                          disabled={salvando === c.id}
                          onValueChange={(v) =>
                            void revisar(c, v ? (v as "correto" | "incorreto") : null, null)
                          }
                          placeholder={t("Não revisado")}
                          options={[
                            { value: "", label: t("Não revisado") },
                            { value: "correto", label: t("Correto") },
                            { value: "incorreto", label: t("Incorreto") },
                          ]}
                        />
                        {c.revisao === "incorreto" && (
                          <Combobox
                            aria-label={t("Agente esperado")}
                            className="h-8 w-56 text-xs"
                            value={c.agent_id_esperado ?? ""}
                            disabled={salvando === c.id}
                            onValueChange={(v) => void revisar(c, "incorreto", v || null)}
                            placeholder={t("Escolher agente esperado")}
                            options={[
                              { value: "", label: t("Escolher agente esperado") },
                              // Um agente pode responder por mais de uma intenção: a opção é o
                              // agente, e o rótulo junta as intenções dele neste roteador.
                              ...[
                                ...dados.membros
                                  .filter((m) => m.router_id === c.router_id)
                                  .reduce(
                                    (por, m) =>
                                      por.set(m.agent_id, [
                                        ...(por.get(m.agent_id) ?? []),
                                        m.intent_name,
                                      ]),
                                    new Map<string, string[]>(),
                                  ),
                              ].map(([agentId, intencoes]) => ({
                                value: agentId,
                                label: intencoes.join(" · "),
                              })),
                            ]}
                          />
                        )}
                      </>
                    )}
                  </div>
                </Card>
              ))}
            </div>
          ) : (
            <Card className="p-6 text-sm text-muted-foreground">
              {t("Ainda não há decisões de roteamento nesses filtros.")}
            </Card>
          ))}
      </div>
    </PaginaDeConfiguracao>
  );
}
