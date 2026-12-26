"use client";

import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useForm } from "@/hooks/forms/useForms";
import { useTagDeIdioma } from "@/hooks/i18n/useLocaleDeData";
import { useT } from "@/hooks/i18n/useT";
import { useLeadCaptures, type DesfechoDaCaptacao, type LeadCaptureRow } from "@/hooks/webhooks/useLeadCaptures";
import type { Formulario } from "@/lib/forms/definicao";
import { ArrowSquareOut, Tray } from "@/lib/ui/icons";
import { MOTIVO_DA_RECUSA_LABEL, type MotivoDaRecusa } from "@/lib/webhooks/captacao";

const STATUS: Record<DesfechoDaCaptacao, { rotulo: string; variante: "success" | "neutral" | "error" }> = {
  criado: { rotulo: "Lead criado", variante: "success" },
  atualizado: { rotulo: "Lead atualizado", variante: "success" },
  contato: { rotulo: "Contato salvo", variante: "success" },
  duplicado: { rotulo: "Reenvio", variante: "neutral" },
  recusado: { rotulo: "Sem lead", variante: "error" },
};

function valorLegivel(valor: unknown, t: (s: string) => string): string {
  if (valor === true) return t("Sim");
  if (valor === false) return t("Não");
  return valor === null || valor === undefined ? "—" : String(valor);
}

export function AbaEnvios({ form }: { form: Formulario }) {
  const t = useT();
  const { data: atual } = useForm(form.id);
  const lista = useLeadCaptures({ source_id: form.id, source_kind: "form" });
  const linhas = lista.data?.pages.flatMap((p) => p.data) ?? [];
  const numeros = atual ?? form;

  return (
    <div className="flex flex-col gap-5 pt-2">
      <dl className="grid gap-4 sm:grid-cols-3">
        {[
          { nome: t("Total de envios"), valor: numeros.envios },
          { nome: t("Leads criados"), valor: numeros.oportunidades },
          { nome: t("Campanha com mais envios"), valor: numeros.campanha_top ?? "—" },
        ].map((n) => (
          <div key={n.nome} className="rounded-[14px] border bg-card p-5">
            <dt className="text-[13px] text-muted-foreground">{n.nome}</dt>
            <dd className="mt-1 truncate font-display text-2xl font-semibold tabular-nums">{n.valor}</dd>
          </div>
        ))}
      </dl>

      {lista.isLoading ? (
        <Skeleton className="h-48 w-full rounded-[14px]" />
      ) : lista.isError ? (
        <div className="space-y-3 rounded-[14px] border bg-card p-8 text-center">
          <p className="text-sm">{t("Não foi possível carregar os envios.")}</p>
          <Button variant="secondary" onClick={() => void lista.refetch()}>
            {t("Tentar de novo")}
          </Button>
        </div>
      ) : linhas.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-[14px] border bg-card px-6 py-12 text-center">
          <Tray size={32} className="text-accent-text" aria-hidden />
          <p className="max-w-[46ch] text-sm text-muted-foreground">
            {t("Ninguém respondeu ainda. Compartilhe o link: cada resposta aparece aqui na hora.")}
          </p>
        </div>
      ) : (
        <>
          <div className="overflow-x-auto rounded-[14px] border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("Data")}</TableHead>
                  <TableHead>{t("Dados")}</TableHead>
                  <TableHead>{t("Origem")}</TableHead>
                  <TableHead>{t("Status")}</TableHead>
                  <TableHead>{t("Lead")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {linhas.map((l) => (
                  <Envio key={l.id} linha={l} form={form} />
                ))}
              </TableBody>
            </Table>
          </div>
          {lista.hasNextPage && (
            <div className="flex justify-center">
              <Button variant="secondary" disabled={lista.isFetchingNextPage} carregando={lista.isFetchingNextPage} onClick={() => void lista.fetchNextPage()}>
                {lista.isFetchingNextPage ? t("Carregando…") : t("Carregar mais")}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Envio({ linha, form }: { linha: LeadCaptureRow; form: Formulario }) {
  const t = useT();
  const idioma = useTagDeIdioma();
  const status = STATUS[linha.outcome];
  const rotuloDe = (chave: string) => form.fields.find((c) => c.key === chave)?.label ?? chave;
  const dados: Array<[string, unknown]> = [
    [t("Nome"), linha.captured_name],
    [t("E-mail"), linha.captured_email],
    [t("Telefone"), linha.captured_phone],
    ...Object.entries(linha.fields ?? {}).map(([k, v]): [string, unknown] => [rotuloDe(k), v]),
  ];
  const campanha = linha.utm?.utm_campaign ?? linha.utm?.utm_source;
  return (
    <TableRow className="align-top">
      <TableCell className="whitespace-nowrap tabular-nums">
        {new Date(linha.received_at).toLocaleString(idioma, { dateStyle: "short", timeStyle: "short" })}
      </TableCell>
      <TableCell className="min-w-64">
        <dl className="space-y-0.5 text-sm">
          {dados
            .filter(([, v]) => v !== null && v !== undefined && v !== "")
            .map(([nome, v]) => (
              <div key={nome} className="break-words">
                <dt className="inline text-muted-foreground">{nome}: </dt>
                <dd className="inline">{valorLegivel(v, t)}</dd>
              </div>
            ))}
        </dl>
      </TableCell>
      <TableCell className="max-w-64 text-sm break-words text-muted-foreground">
        {linha.origin?.endsWith(`/f/${form.token}`) ? t("Link público") : (linha.origin ?? "—")}
        {campanha && <span className="mt-0.5 block">{t("Campanha")}: {campanha}</span>}
      </TableCell>
      <TableCell className="max-w-64">
        <Badge variant={status.variante}>{t(status.rotulo)}</Badge>
        {linha.reject_reason && (
          <p className="mt-1 text-[13px] text-muted-foreground">
            {t(MOTIVO_DA_RECUSA_LABEL[linha.reject_reason as MotivoDaRecusa] ?? linha.reject_reason)}
          </p>
        )}
        {linha.external_webhook_status && (
          <p className="mt-1 text-[13px] text-muted-foreground">
            {linha.external_webhook_status === "entregue"
              ? t("Webhook externo entregue")
              : linha.external_webhook_status === "falhou"
                ? t("Webhook externo falhou")
                : t("Webhook externo em envio")}
          </p>
        )}
      </TableCell>
      <TableCell>
        {linha.lead_id ? (
          <Link href={`/app/leads/${linha.lead_id}`} className="inline-flex min-h-11 items-center gap-1 font-medium text-(--ui-link) hover:underline lg:min-h-0">
            {t("Ver")} <ArrowSquareOut size={14} aria-hidden />
          </Link>
        ) : (
          "—"
        )}
      </TableCell>
    </TableRow>
  );
}
