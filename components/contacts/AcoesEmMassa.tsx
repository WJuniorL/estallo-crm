"use client";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { showApiError } from "@/components/feedback/ApiErrorToast";
import { SeletorDeTags } from "@/components/tags/SeletorDeTags";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";
import { HEADER_ORG_DA_ABA, orgDaAba } from "@/lib/auth/org-da-aba";
import { normalizarTag } from "@/lib/contacts/tag-normalizada";
import type { Alvo, FiltroDaLista } from "@/lib/contacts/em-massa";
import { DownloadSimple, Tag, Trash, X } from "@/lib/ui/icons";

interface Resultado {
  alvo: number;
  feitos: number;
  sem_mudanca: number;
  bloqueados: number;
  falhas: number;
  truncado: boolean;
}

/** Baixa o CSV do alvo. Também usado pelo botão "Exportar" do topo da tela. */
export async function exportarContatos(alvo: Alvo, t: (s: string) => string): Promise<void> {
  const aba = orgDaAba();
  const res = await fetch("/api/v1/contacts/export", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...(aba?.orgId ? { [HEADER_ORG_DA_ABA]: aba.orgId } : {}) },
    body: JSON.stringify({ alvo }),
  });
  if (!res.ok) {
    toast.error(t("Não foi possível exportar os contatos."));
    return;
  }
  const blob = await res.blob();
  const nome = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? "contatos.csv";
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  a.click();
  URL.revokeObjectURL(url);
  if (res.headers.get("X-Export-Truncado"))
    toast.info(`${t("Exportados os primeiros")} ${res.headers.get("X-Export-Truncado")} ${t("contatos")}.`);
}

/**
 * A barra das ações em massa da tela de Contatos. Aparece com algo marcado.
 * Com a página inteira marcada e mais resultados no filtro, oferece "todos os N
 * deste filtro" — aí o servidor resolve o filtro, não a lista da tela.
 */
export function AcoesEmMassa({
  marcados,
  todosDoFiltro,
  filtro,
  paginaInteiraMarcada,
  haMais,
  onSelecionarTodosDoFiltro,
  onLimpar,
}: {
  marcados: ReadonlySet<string>;
  todosDoFiltro: boolean;
  filtro: FiltroDaLista;
  paginaInteiraMarcada: boolean;
  haMais: boolean;
  onSelecionarTodosDoFiltro: () => void;
  onLimpar: () => void;
}) {
  const t = useT();
  const qc = useQueryClient();
  const [totalDoFiltro, setTotalDoFiltro] = useState<{ total: number; truncado: boolean } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [tagsDaAcao, setTagsDaAcao] = useState<string[]>([]);
  const [tagAberto, setTagAberto] = useState<"adicionar_tags" | "remover_tags" | null>(null);
  const [apagarAberto, setApagarAberto] = useState(false);
  const [confirmacao, setConfirmacao] = useState("");

  const alvo: Alvo = todosDoFiltro ? { filtro } : { ids: [...marcados] };
  const quantos = todosDoFiltro ? (totalDoFiltro?.total ?? null) : marcados.size;

  // O total do filtro vem do servidor: a tela só conhece as páginas carregadas.
  const chaveDoFiltro = JSON.stringify(filtro);
  useEffect(() => {
    if (!todosDoFiltro && !(paginaInteiraMarcada && haMais)) return;
    let vivo = true;
    apiClient
      .post<{ data: { total: number; truncado: boolean } }>("/api/v1/contacts/bulk", {
        acao: "contar",
        alvo: { filtro: JSON.parse(chaveDoFiltro) as FiltroDaLista },
      })
      .then((r) => vivo && setTotalDoFiltro(r.data))
      .catch(() => vivo && setTotalDoFiltro(null));
    return () => {
      vivo = false;
    };
  }, [todosDoFiltro, paginaInteiraMarcada, haMais, chaveDoFiltro]);

  if (marcados.size === 0 && !todosDoFiltro) return null;

  async function executar(acao: "apagar" | "adicionar_tags" | "remover_tags") {
    setOcupado(true);
    try {
      const r = await apiClient.post<{ data: Resultado }>("/api/v1/contacts/bulk", {
        acao,
        alvo,
        ...(acao === "apagar" ? {} : { tags: tagsDaAcao }),
      });
      const d = r.data;
      const partes = [
        `${d.feitos} ${acao === "apagar" ? t("apagados") : t("atualizados")}`,
        d.sem_mudanca ? `${d.sem_mudanca} ${t("já estavam assim")}` : "",
        d.bloqueados ? `${d.bloqueados} ${t("com compromisso registrado, mantidos")}` : "",
        d.falhas ? `${d.falhas} ${t("com erro")}` : "",
      ].filter(Boolean);
      (d.falhas || d.bloqueados ? toast.warning : toast.success)(partes.join(" · "));
      if (d.truncado) toast.info(`${t("Só os primeiros")} ${d.alvo} ${t("contatos foram alcançados.")}`);
      qc.invalidateQueries({ queryKey: ["contacts"] });
      qc.invalidateQueries({ queryKey: ["contact-tag-vocabulary"] });
      setTagAberto(null);
      setTagsDaAcao([]);
      setApagarAberto(false);
      setConfirmacao("");
      onLimpar();
    } catch (err) {
      showApiError(err);
    } finally {
      setOcupado(false);
    }
  }

  const painelDeTag = (acao: "adicionar_tags" | "remover_tags", rotulo: string, icone: React.ReactNode) => (
    <Popover
      open={tagAberto === acao}
      onOpenChange={(o) => {
        setTagAberto(o ? acao : null);
        if (!o) setTagsDaAcao([]);
      }}
    >
      <PopoverTrigger asChild>
        <Button size="sm" variant="outline" disabled={ocupado} carregando={ocupado} data-testid={`contatos-massa-${acao}`}>
          {icone}
          {rotulo}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 space-y-3">
        <SeletorDeTags
          entidade="contact"
          valor={tagsDaAcao}
          onChange={setTagsDaAcao}
          normalizar={normalizarTag}
          rotulo={rotulo}
        />
        <Button
          size="sm"
          className="w-full"
          disabled={ocupado || tagsDaAcao.length === 0} carregando={ocupado}
          onClick={() => void executar(acao)}
        >
          {ocupado ? t("Aplicando…") : `${rotulo} (${quantos ?? "…"})`}
        </Button>
      </PopoverContent>
    </Popover>
  );

  return (
    <div
      className="flex flex-wrap items-center gap-2 rounded-lg border border-primary/30 bg-muted p-2 text-sm"
      data-testid="contatos-acoes-em-massa"
    >
      <span className="font-medium">
        {todosDoFiltro
          ? quantos === null
            ? t("Todos os contatos deste filtro")
            : `${t("Todos os")} ${quantos}${totalDoFiltro?.truncado ? "+" : ""} ${t("contatos deste filtro")}`
          : `${marcados.size} ${marcados.size === 1 ? t("contato selecionado") : t("contatos selecionados")}`}
      </span>
      {!todosDoFiltro && paginaInteiraMarcada && haMais && (
        <button
          type="button"
          className="text-accent-text underline-offset-2 hover:underline"
          onClick={onSelecionarTodosDoFiltro}
          data-testid="contatos-selecionar-todos-do-filtro"
        >
          {totalDoFiltro
            ? `${t("Selecionar todos os")} ${totalDoFiltro.total}${totalDoFiltro.truncado ? "+" : ""} ${t("contatos deste filtro")}`
            : t("Selecionar todos os contatos deste filtro")}
        </button>
      )}
      <div className="ml-auto flex flex-wrap items-center gap-2">
        {painelDeTag("adicionar_tags", t("Adicionar tag"), <Tag size={14} aria-hidden />)}
        {painelDeTag("remover_tags", t("Remover tag"), <Tag size={14} aria-hidden />)}
        <Button
          size="sm"
          variant="outline"
          disabled={ocupado} carregando={ocupado}
          onClick={async () => {
            setOcupado(true);
            await exportarContatos(alvo, t).finally(() => setOcupado(false));
          }}
          data-testid="contatos-massa-exportar"
        >
          <DownloadSimple size={14} aria-hidden />
          {t("Exportar")}
        </Button>
        <Button
          size="sm"
          variant="destructive"
          disabled={ocupado || quantos === null} carregando={ocupado}
          onClick={() => setApagarAberto(true)}
          data-testid="contatos-massa-apagar"
        >
          <Trash size={14} aria-hidden />
          {t("Apagar")}
        </Button>
        <Button size="icon" variant="ghost" className="h-8 w-8" onClick={onLimpar} aria-label={t("Limpar seleção")}>
          <X size={14} aria-hidden />
        </Button>
      </div>

      <AlertDialog
        open={apagarAberto}
        onOpenChange={(o) => {
          setApagarAberto(o);
          if (!o) setConfirmacao("");
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("Apagar")} {quantos} {quantos === 1 ? t("contato") : t("contatos")}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t(
                "Cada contato é apagado com as conversas dele, como no apagar de um contato só. Quem tem compromisso registrado é mantido. Não dá para desfazer.",
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2">
            <p className="text-sm">
              {t("Para confirmar, digite")} <strong>{quantos}</strong>
            </p>
            <Input
              value={confirmacao}
              onChange={(e) => setConfirmacao(e.target.value)}
              inputMode="numeric"
              autoFocus
              aria-label={t("Número de contatos para confirmar")}
              data-testid="contatos-massa-confirmar-numero"
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={ocupado}>{t("Cancelar")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={ocupado || confirmacao.trim() !== String(quantos)} carregando={ocupado}
              onClick={(e) => {
                e.preventDefault();
                void executar("apagar");
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {ocupado ? t("Apagando…") : t("Apagar")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
