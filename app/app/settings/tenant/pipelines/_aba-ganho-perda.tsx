"use client";
import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useT } from "@/hooks/i18n/useT";
import { normalizar } from "@/lib/busca/busca-tolerante";
import { CATEGORIAS_DE_PERDA } from "@/lib/schemas/leads";
import { Plus, SlidersHorizontal, Trash } from "@/lib/ui/icons";

import type { Contexto, MotivoDePerda } from "./_estado";

/** Ganho e perda: vocabulário, exigência de motivo (independente por funil) e a lista de motivos. */

const SEM_CATEGORIA = "__sem__";

interface Linha {
  label: string;
  categoria: string | null;
}

export function AbaGanhoPerda({ ctx }: { ctx: Contexto }) {
  const t = useT();
  const { r, setR, podeEditarConfig } = ctx;
  const [gerenciando, setGerenciando] = useState<"ganho" | "perda" | null>(null);

  const cartao = (ehPerda: boolean) => {
    const tipo = ehPerda ? "perda" : "ganho";
    const motivos = ehPerda ? r.lost_reasons.map((m) => m.label) : r.won_reasons;
    const exige = ehPerda ? r.lost_reason_required : r.won_reason_required;
    return (
      <div className="flex flex-col rounded-[14px] border border-border bg-surface p-5 sm:px-6" data-testid={`cartao-${tipo}`}>
        <div className="flex items-center gap-2">
          <h3 className="font-[family-name:var(--font-sora)] text-[17px] font-semibold">{t(ehPerda ? "Motivos de perda" : "Motivos de ganho")}</h3>
          <span className="rounded-md bg-surface-elevated px-1.5 py-0.5 text-xs font-bold text-text-muted" data-testid={`contagem-${tipo}`}>{motivos.length}</span>
        </div>
        <label className="mt-4 flex cursor-pointer items-center gap-3 text-sm">
          <Switch
            checked={exige}
            disabled={!podeEditarConfig}
            data-testid={`exigir-${tipo}`}
            aria-label={t(ehPerda ? "Exigir motivo ao fechar como perda" : "Exigir motivo ao fechar como ganho")}
            onCheckedChange={(v) => setR((x) => ({ ...x, ...(ehPerda ? { lost_reason_required: v } : { won_reason_required: v }) }))}
          />
          <span>{t(ehPerda ? "Exigir motivo ao fechar como perda" : "Exigir motivo ao fechar como ganho")}</span>
        </label>
        <div className="mt-3 min-h-[92px] flex-1">
          {motivos.length > 0 ? (
            <>
              {motivos.slice(0, 3).map((m) => (
                <div key={m} className="border-t border-border py-2 text-sm first:border-0">
                  <span className="block truncate" title={m}>{m}</span>
                </div>
              ))}
              <small className="mt-1 block text-[13px] text-text-muted">
                {motivos.length > 3
                  ? `+${motivos.length - 3} ${motivos.length === 4 ? t("outro motivo") : t("outros motivos")}`
                  : t("Todos os motivos estão visíveis")}
              </small>
            </>
          ) : (
            <small className="block text-[13px] leading-relaxed text-text-muted">
              {t("Nenhum motivo cadastrado.")}{" "}
              {ehPerda ? t("Adicione motivos para classificar as perdas.") : t("O motivo pode ser escrito livremente até você definir uma lista.")}
            </small>
          )}
        </div>
        <Button variant="secondary" className="mt-3 self-start" data-testid={`gerenciar-${tipo}`} aria-label={t(ehPerda ? "Gerenciar motivos de perda" : "Gerenciar motivos de ganho")} disabled={!podeEditarConfig} onClick={() => setGerenciando(tipo)}>
          <SlidersHorizontal size={18} aria-hidden />
          {t("Gerenciar motivos")}
        </Button>
      </div>
    );
  };

  return (
    <div className="space-y-5" data-testid="aba-ganho-perda">
      <div className="rounded-[14px] border border-border bg-surface p-5 sm:px-6">
        <h3 className="font-[family-name:var(--font-sora)] text-[17px] font-semibold">{t("Vocabulário do funil")}</h3>
        {!podeEditarConfig ? (
          <p className="mt-1.5 text-[13px] text-text-muted" data-testid="somente-admin">{t("Só administradores editam o vocabulário e os motivos. Você pode consultar.")}</p>
        ) : null}
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="text-sm font-semibold">
            {t("Nome da etapa de ganho")}
            <Input id="vocabulario-ganho" data-testid="vocabulario-ganho" className="mt-1.5 font-medium" value={r.vocabulary_won} maxLength={60} disabled={!podeEditarConfig} aria-invalid={!r.vocabulary_won.trim() || undefined} onChange={(e) => setR((x) => ({ ...x, vocabulary_won: e.target.value }))} />
          </label>
          <label className="text-sm font-semibold">
            {t("Nome da etapa de perda")}
            <Input data-testid="vocabulario-perda" className="mt-1.5 font-medium" value={r.vocabulary_lost} maxLength={60} disabled={!podeEditarConfig} aria-invalid={!r.vocabulary_lost.trim() || undefined} onChange={(e) => setR((x) => ({ ...x, vocabulary_lost: e.target.value }))} />
          </label>
        </div>
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        {cartao(false)}
        {cartao(true)}
      </div>
      {gerenciando ? (
        <GerenciarMotivos
          key={gerenciando}
          tipo={gerenciando}
          inicial={gerenciando === "perda" ? r.lost_reasons : r.won_reasons.map((label) => ({ label, categoria: null }))}
          aoFechar={() => setGerenciando(null)}
          aoSalvar={(linhas) => {
            setR((x) =>
              gerenciando === "perda"
                ? { ...x, lost_reasons: linhas.map<MotivoDePerda>((l) => ({ label: l.label.trim(), categoria: l.categoria })) }
                : { ...x, won_reasons: linhas.map((l) => l.label.trim()) },
            );
            setGerenciando(null);
          }}
        />
      ) : null}
    </div>
  );
}

function GerenciarMotivos({
  tipo,
  inicial,
  aoFechar,
  aoSalvar,
}: {
  tipo: "ganho" | "perda";
  inicial: Linha[];
  aoFechar: () => void;
  aoSalvar: (l: Linha[]) => void;
}) {
  const t = useT();
  const perda = tipo === "perda";
  const [linhas, setLinhas] = useState<Linha[]>(() => inicial.map((l) => ({ ...l })));
  const [busca, setBusca] = useState("");
  const [lote, setLote] = useState(false);
  const [texto, setTexto] = useState("");
  const [aviso, setAviso] = useState("");
  const [invalido, setInvalido] = useState<number | null>(null);

  const visiveis = useMemo(() => {
    const termo = normalizar(busca.trim());
    return linhas.map((l, i) => ({ l, i })).filter(({ l }) => !termo || normalizar(l.label).includes(termo));
  }, [linhas, busca]);

  function incluir(): boolean {
    const novos = texto.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
    const vistos = new Set(linhas.map((l) => normalizar(l.label.trim())));
    const entram: Linha[] = [];
    for (const n of novos) {
      if (!vistos.has(normalizar(n))) {
        entram.push({ label: n, categoria: null });
        vistos.add(normalizar(n));
      }
    }
    if (!entram.length) {
      setAviso(t("Informe um motivo novo."));
      return false;
    }
    setLinhas((x) => [...entram, ...x]);
    setBusca("");
    setTexto("");
    setLote(false);
    setAviso(`${t("Incluídos na lista")}: ${entram.length}`);
    return true;
  }

  function salvar() {
    if (lote && texto.trim() && !incluir()) return;
    const vistos = new Set<string>();
    for (let i = 0; i < linhas.length; i++) {
      const v = linhas[i]!.label.trim();
      if (!v || vistos.has(normalizar(v))) {
        setBusca("");
        setInvalido(i);
        setAviso(v ? t("Motivo repetido.") : t("Preencha ou remova o motivo vazio."));
        requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-key="${i}"]`)?.focus());
        return;
      }
      vistos.add(normalizar(v));
    }
    aoSalvar(linhas);
  }

  return (
    <Dialog open onOpenChange={(a) => !a && aoFechar()}>
      {/* Altura FIXA: abrir/escolher/fechar um seletor não pode mexer no tamanho do modal. */}
      <DialogContent className="flex h-[min(640px,88dvh)] max-w-[560px] flex-col gap-0 overflow-hidden p-0" data-testid="modal-motivos">
        <div className="shrink-0 border-b border-border p-5 pr-12">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {t(perda ? "Motivos de perda" : "Motivos de ganho")}
              <span className="rounded-md bg-surface-elevated px-1.5 py-0.5 text-xs font-bold text-text-muted" data-testid="modal-motivos-total">{linhas.length}</span>
            </DialogTitle>
            <DialogDescription>{perda ? t("Edite cada motivo e selecione a origem da perda.") : t("Com uma lista, só os motivos cadastrados serão aceitos.")}</DialogDescription>
          </DialogHeader>
          <div className="mt-3 flex gap-2">
            <Input type="search" aria-label={t("Buscar motivo")} placeholder={t("Buscar motivo")} value={busca} onChange={(e) => setBusca(e.target.value)} className="min-w-0 flex-1" />
            <Button variant="secondary" data-testid="motivos-adicionar" onClick={() => setLote((v) => !v)}>
              <Plus size={18} aria-hidden />
              {t("Adicionar")}
            </Button>
          </div>
          {lote ? (
            <div className="mt-2">
              <textarea
                autoFocus
                aria-label={t("Novos motivos")}
                data-testid="motivos-lote"
                placeholder={t("Separe os motivos por vírgulas ou quebras de linha")}
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                className="min-h-20 w-full rounded-[10px] border border-(--ui-control-border) bg-(--ui-control-bg) p-3 text-sm"
              />
              <div className="mt-2 flex justify-end gap-2">
                <Button variant="secondary" size="sm" onClick={() => { setLote(false); setTexto(""); }}>{t("Voltar")}</Button>
                <Button size="sm" data-testid="motivos-incluir" onClick={incluir}>{t("Incluir na lista")}</Button>
              </div>
            </div>
          ) : null}
        </div>
        <div className="min-h-0 flex-1 overflow-auto p-3" data-testid="motivos-lista">
          {visiveis.length === 0 ? (
            <p className="p-4 text-sm text-text-muted">{busca ? t("Nenhum motivo encontrado.") : t("Use Adicionar para cadastrar um ou vários motivos.")}</p>
          ) : (
            visiveis.map(({ l, i }) => (
              <div key={i} className="flex items-center gap-2 py-1.5">
                <Input
                  data-key={i}
                  aria-label={`${t("Motivo")} ${i + 1}`}
                  aria-invalid={invalido === i || undefined}
                  value={l.label}
                  title={l.label}
                  className="min-w-0 flex-1"
                  onChange={(e) => {
                    setInvalido(null);
                    setLinhas((x) => x.map((y, j) => (j === i ? { ...y, label: e.target.value } : y)));
                  }}
                />
                {perda ? (
                  <Select value={l.categoria ?? SEM_CATEGORIA} onValueChange={(v) => setLinhas((x) => x.map((y, j) => (j === i ? { ...y, categoria: v === SEM_CATEGORIA ? null : v } : y)))}>
                    <SelectTrigger aria-label={`${t("Origem da perda")} ${i + 1}`} className="w-40 shrink-0">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={SEM_CATEGORIA}>{t("Sem categoria")}</SelectItem>
                      {[...new Set([...CATEGORIAS_DE_PERDA, ...(l.categoria ? [l.categoria] : [])])].map((c) => (
                        <SelectItem key={c} value={c}>{c}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : null}
                <Button variant="ghost" size="icon" aria-label={`${t("Remover motivo")} ${i + 1}`} onClick={() => setLinhas((x) => x.filter((_, j) => j !== i))}>
                  <Trash size={18} aria-hidden />
                </Button>
              </div>
            ))
          )}
        </div>
        <footer className="flex shrink-0 items-center gap-2 border-t border-border p-4">
          <small className="min-w-0 flex-1 text-[13px] text-text-muted" role="status" id="motivos-feedback">
            {aviso || t("Depois, use “Salvar alterações” no funil.")}
          </small>
          <Button variant="secondary" onClick={aoFechar}>{t("Cancelar")}</Button>
          <Button data-testid="motivos-salvar" onClick={salvar}>{t("Salvar motivos")}</Button>
        </footer>
      </DialogContent>
    </Dialog>
  );
}
