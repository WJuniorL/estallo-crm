"use client";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "@/hooks/navegacao/useRouter";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useT } from "@/hooks/i18n/useT";
import { chaveDaConfig, useConfigDoFunil, useSalvarConfig } from "@/hooks/pipelines/useConfigDoFunil";
import { apiClient } from "@/lib/api/client";
import { ApiError } from "@/lib/api/types";
import { normalizar } from "@/lib/busca/busca-tolerante";
import { EsqueletoDoPainelDoFunil } from "./_esqueleto";
import { montarPayload } from "./_estado";
import {
  Archive,
  ArrowSquareOut,
  CaretDown,
  CaretRight,
  Check,
  CircleNotch,
  FlowArrow,
  Flag,
  Kanban,
  ListNumbers,
  SlidersHorizontal,
} from "@/lib/ui/icons";
import { cn } from "@/lib/utils";

import { AbaEtapas } from "./_aba-etapas";
import { AbaGanhoPerda } from "./_aba-ganho-perda";
import { AbaMovimentacao } from "./_aba-movimentacao";
import {
  ativas,
  mudou,
  rascunhoDe,
  validarRascunho,
  type AbaDaConfig,
  type ConfigLida,
  type ErroDeValidacao,
  type FunilDaLista,
  type Rascunho,
} from "./_estado";

const ABAS: Array<{ id: AbaDaConfig; Icone: typeof Kanban }> = [
  { id: "etapas", Icone: ListNumbers },
  { id: "movimentacao", Icone: FlowArrow },
  { id: "ganho-perda", Icone: Flag },
  { id: "campos", Icone: SlidersHorizontal },
];

const CHAVE_ULTIMO_FUNIL = "estallo.config.funis.ultimo";

/**
 * A tela de configuração de funis (v8): um funil por vez, quatro abas e UM rascunho.
 *
 * ⚠️ O QUE É IMEDIATO E O QUE É PENDENTE. Pendente (grava em «Salvar alterações»): tudo das quatro
 * abas — etapas, ordem, funções, exclusões e transferências de leads, motivos, vocabulário e regras do
 * agente. Imediato (outra rota, outro botão): arquivar, restaurar e excluir o FUNIL — por isso exigem
 * o rascunho limpo.
 *
 * O servidor é a verdade: o rascunho nasce da leitura (`rascunhoDe`), «Descartar» volta a ela, e o
 * sucesso só é anunciado depois da resposta do PUT. Se a revisão mudou por baixo, o PUT recusa (409)
 * e a tela oferece recarregar — nunca sobrescreve edição de outra pessoa.
 */
export function TelaDeConfiguracaoDoFunil({
  funis,
  funilInicialId,
  abaInicial,
  podeEditarConfig,
}: {
  funis: FunilDaLista[];
  funilInicialId: string | null;
  abaInicial: AbaDaConfig;
  podeEditarConfig: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const qc = useQueryClient();
  // Navegar para Campos é uma ida ao servidor: o botão mostra que está abrindo.
  const [abrindoCampos, iniciarAbertura] = useTransition();
  const abrirCampos = () => iniciarAbertura(() => router.push("/app/crm/campos"));

  const [funilId, setFunilId] = useState<string | null>(funilInicialId);
  const [aba, setAba] = useState<AbaDaConfig>(abaInicial);
  const [ativaKey, setAtivaKey] = useState("");
  const [detalhe, setDetalhe] = useState(false);
  const [base, setBase] = useState<{ config: ConfigLida; rascunho: Rascunho } | null>(null);
  const [r, setRascunho] = useState<Rascunho | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [erroDeCampo, setErroDeCampo] = useState<ErroDeValidacao | null>(null);
  const [seletor, setSeletor] = useState(false);
  const [arquivados, setArquivados] = useState(false);
  const [pendente, setPendente] = useState<null | { tipo: "funil"; id: string } | { tipo: "campos" }>(null);
  const [arquivarFunil, setArquivarFunil] = useState<null | "aviso" | "confirmar" | "excluir">(null);
  const [excluirNome, setExcluirNome] = useState("");
  const [paraExcluir, setParaExcluir] = useState<FunilDaLista | null>(null);
  const [ocupadoDoFunil, setOcupadoDoFunil] = useState(false);

  const leitura = useConfigDoFunil(funilId);
  const salvar = useSalvarConfig(funilId ?? "nenhum");
  const dirty = !!(base && r && mudou(base.rascunho, r));

  // O rascunho nasce da leitura — na troca de funil, ou quando a leitura muda e não há edição pendente.
  useEffect(() => {
    const d = leitura.data;
    if (!d || d.pipeline.id !== funilId) return;
    if (base && base.config.pipeline.id === d.pipeline.id && (base.config.revision === d.revision || dirty)) return;
    const rascunho = rascunhoDe(d);
    setBase({ config: d, rascunho });
    setRascunho(rascunho);
    setErroGeral(null);
    setErroDeCampo(null);
    setAtivaKey((k) => (rascunho.etapas.some((e) => e.key === k && !e.archived) ? k : (ativas(rascunho)[0]?.key ?? "")));
  }, [leitura.data, funilId]); // eslint-disable-line react-hooks/exhaustive-deps

  const desatualizado = !!(dirty && leitura.data && base && leitura.data.pipeline.id === base.config.pipeline.id && leitura.data.revision !== base.config.revision);

  // Preferência de acesso (não é fonte de verdade de nada): o último funil aberto.
  useEffect(() => {
    if (funilId) {
      try {
        localStorage.setItem(CHAVE_ULTIMO_FUNIL, funilId);
      } catch {
        /* navegador sem storage: a preferência é só conforto */
      }
    }
  }, [funilId]);
  useEffect(() => {
    if (funilInicialId) return;
    try {
      const ultimo = localStorage.getItem(CHAVE_ULTIMO_FUNIL);
      const alvo = funis.find((f) => f.id === ultimo && !f.is_archived) ?? funis.find((f) => !f.is_archived);
      if (alvo) setFunilId(alvo.id);
    } catch {
      const alvo = funis.find((f) => !f.is_archived);
      if (alvo) setFunilId(alvo.id);
    }
  }, [funilInicialId, funis]);

  // Recarga/saída com pendência.
  useEffect(() => {
    if (!dirty) return;
    const aviso = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", aviso);
    return () => window.removeEventListener("beforeunload", aviso);
  }, [dirty]);

  // URL: funil e aba, sem recarregar nem empilhar histórico.
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    if (funilId) p.set("funil", funilId);
    p.set("aba", aba);
    window.history.replaceState(null, "", `${window.location.pathname}?${p.toString()}`);
  }, [funilId, aba]);

  const setR = useCallback((f: (x: Rascunho) => Rascunho) => setRascunho((x) => (x ? f(x) : x)), []);

  const etapasDeOutroFunil = useCallback(
    (id: string) => {
      const c = qc.getQueryData<ConfigLida>(chaveDaConfig(id));
      return c ? c.stages.filter((e) => !e.is_archived).map((e) => ({ key: e.id, archived: false })) : null;
    },
    [qc],
  );

  async function gravar(): Promise<boolean> {
    if (!base || !r || !funilId || salvando) return false;
    setErroGeral(null);
    const erro = validarRascunho(r, etapasDeOutroFunil, funilId);
    if (erro) {
      setErroDeCampo(erro);
      setAba(erro.aba);
      if (erro.etapaKey) {
        setAtivaKey(erro.etapaKey);
        setDetalhe(true);
      }
      setErroGeral(erro.mensagem);
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          const alvo = document.getElementById(erro.campo);
          alvo?.scrollIntoView({ block: "center" });
          alvo?.focus();
        }),
      );
      return false;
    }
    setErroDeCampo(null);
    setSalvando(true);
    try {
      await salvar.mutateAsync(montarPayload(r, base.config.revision, funilId));
      const fresco = await qc.fetchQuery({ queryKey: chaveDaConfig(funilId), staleTime: 0, queryFn: () => apiClient.get<{ data: ConfigLida }>(`/api/v1/pipelines/${funilId}/config`).then((x) => x.data) });
      const rascunho = rascunhoDe(fresco);
      setBase({ config: fresco, rascunho });
      setRascunho(rascunho);
      setAtivaKey((k) => (rascunho.etapas.some((e) => e.key === k && !e.archived) ? k : (ativas(rascunho)[0]?.key ?? "")));
      toast.success(t("Alterações salvas."));
      router.refresh();
      return true;
    } catch (e) {
      const mensagem = e instanceof ApiError ? e.message : t("Não deu para salvar agora. Tente de novo em instantes.");
      setErroGeral(mensagem);
      toast.error(mensagem);
      if (e instanceof ApiError && e.status === 409) void leitura.refetch();
      return false;
    } finally {
      setSalvando(false);
    }
  }

  function descartar() {
    if (!base) return;
    setRascunho(base.rascunho);
    setErroGeral(null);
    setErroDeCampo(null);
  }

  function trocarDeFunil(id: string) {
    setSeletor(false);
    if (id === funilId) return;
    if (dirty) {
      setPendente({ tipo: "funil", id });
      return;
    }
    irParaFunil(id);
  }
  function irParaFunil(id: string) {
    setBase(null);
    setRascunho(null);
    setDetalhe(false);
    setFunilId(id);
  }

  const funilAtual = funis.find((f) => f.id === funilId) ?? null;
  const ativos = funis.filter((f) => !f.is_archived);
  const arquivadosDaLista = funis.filter((f) => f.is_archived);

  async function operarNoFunil(acao: "arquivar" | "restaurar" | "excluir", alvo: FunilDaLista) {
    setOcupadoDoFunil(true);
    try {
      if (acao === "restaurar") await apiClient.patch(`/api/v1/pipelines/${alvo.id}`, { is_archived: false });
      else await apiClient.delete(`/api/v1/pipelines/${alvo.id}${acao === "excluir" ? "?definitivo=1" : ""}`);
      toast.success(acao === "restaurar" ? t("Funil restaurado.") : acao === "arquivar" ? t("Funil arquivado. Restaure pelo seletor de funis.") : t("Funil excluído."));
      setArquivarFunil(null);
      setParaExcluir(null);
      setArquivados(false);
      if (acao !== "restaurar" && alvo.id === funilId) {
        const proximo = ativos.find((f) => f.id !== alvo.id);
        setBase(null);
        setRascunho(null);
        setFunilId(proximo?.id ?? null);
      }
      if (acao === "restaurar" && !funilId) setFunilId(alvo.id);
      void qc.invalidateQueries({ queryKey: ["config-do-funil"] });
      router.refresh();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : t("Não deu para concluir agora. Tente de novo em instantes."));
    } finally {
      setOcupadoDoFunil(false);
    }
  }

  const ctx = useMemo(
    () => (base && r && funilId ? { r, setR, config: base.config, funilId, funis, podeEditarConfig } : null),
    [base, r, setR, funilId, funis, podeEditarConfig],
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="config-do-funil">
      <nav aria-label={t("Você está em")} className="mb-3 flex items-center gap-1.5 text-[13px] text-text-muted">
        <Link href="/app/settings" className="hover:underline">{t("Configurações")}</Link>
        <CaretRight size={13} aria-hidden />
        <Link href="/app/settings" className="hover:underline">CRM</Link>
        <CaretRight size={13} aria-hidden />
        <span className="font-bold text-text" aria-current="page">{t("Etapas do funil")}</span>
      </nav>

      <div className="flex flex-wrap items-center gap-2.5" data-testid="barra-do-funil">
        <Button variant="secondary" className="h-11 max-w-full min-w-0 font-[family-name:var(--font-sora)] text-xl font-semibold sm:max-w-[50%]" data-testid="seletor-de-funil" onClick={() => setSeletor(true)} aria-haspopup="dialog">
          <Kanban size={22} aria-hidden />
          <span className="truncate">{funilAtual?.name ?? t("Selecionar funil")}</span>
          <CaretDown size={18} aria-hidden />
        </Button>
        {funilAtual ? (
          <Button variant="secondary" className="h-10" data-testid="arquivar-funil" aria-label={t("Arquivar funil")} title={t("Arquivar funil")} onClick={() => setArquivarFunil(dirty ? "aviso" : "confirmar")}>
            <Archive size={18} aria-hidden />
            <span className="max-sm:sr-only">{t("Arquivar funil")}</span>
          </Button>
        ) : null}
        <span className="flex-1" />
        {funilAtual ? (
          <div className="flex items-center gap-2.5">
            <span className="text-[13px] text-text-muted max-lg:hidden" data-testid="pendencias" role="status">{dirty ? t("Alterações pendentes") : ""}</span>
            <Button variant="secondary" data-testid="descartar" disabled={!dirty || salvando} carregando={salvando} onClick={descartar}>{t("Descartar")}</Button>
            <Button data-testid="salvar-alteracoes" disabled={!dirty || salvando} carregando={salvando} onClick={() => void gravar()}>
              {salvando ? t("Salvando…") : t("Salvar alterações")}
            </Button>
          </div>
        ) : null}
      </div>

      {desatualizado ? (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-warning bg-warning-bg p-3 text-sm" role="alert" data-testid="funil-desatualizado">
          {t("Este funil mudou em outro lugar enquanto você editava. Recarregue para ver a versão atual — suas alterações pendentes serão descartadas.")}
          <Button size="sm" variant="secondary" onClick={() => { setBase(null); setRascunho(null); void leitura.refetch(); }}>{t("Recarregar")}</Button>
        </div>
      ) : null}
      {erroGeral ? (
        <div className="mt-3 rounded-xl border border-warning bg-warning-bg p-3 text-sm" role="alert" data-testid="erro-ao-salvar">{erroGeral}</div>
      ) : null}

      {!funilAtual ? (
        <div className="mt-5 rounded-[14px] border border-border bg-surface p-6" data-testid="sem-funil-ativo">
          <h3 className="font-[family-name:var(--font-sora)] text-[17px] font-semibold">{funis.length === 0 ? t("Você ainda não tem nenhum funil.") : t("Nenhum funil ativo")}</h3>
          <p className="mt-1.5 text-[13px] leading-relaxed text-text-muted">
            {funis.length === 0
              ? t("Enquanto isso, o agente atende normalmente, mas não move nenhum card, porque não há etapas. O funil é criado por quem instalou o sistema, direto no banco; depois ele aparece aqui para você escolher a etapa de cada passo.")
              : t("Abra o seletor de funis para consultar ou restaurar os arquivados.")}
          </p>
        </div>
      ) : (
        <Tabs value={aba} onValueChange={(v) => { setAba(v as AbaDaConfig); setDetalhe(false); }} className="mt-4 flex min-h-0 flex-1 flex-col">
          <TabsList className="mb-4 w-full shrink-0 gap-7 max-sm:grid max-sm:grid-cols-2 max-sm:gap-x-4" aria-label={t("Seções do funil")}>
            {ABAS.map(({ id, Icone }) => (
              <TabsTrigger key={id} value={id} data-testid={`aba-${id}`}>
                <Icone size={18} className="mr-2 max-md:hidden" aria-hidden />
                {id === "etapas" ? t("Etapas") : id === "movimentacao" ? t("Movimentação do agente") : id === "ganho-perda" ? t("Ganho e perda") : t("Campos do lead")}
              </TabsTrigger>
            ))}
          </TabsList>
          {leitura.isError ? (
            <div className="rounded-[14px] border border-border bg-surface p-6 text-sm" role="alert" data-testid="config-erro-leitura">
              {t("Não foi possível carregar este funil agora.")}{" "}
              <button type="button" className="underline underline-offset-2" onClick={() => void leitura.refetch()}>{t("Tentar de novo")}</button>
            </div>
          ) : !ctx ? (
            <div role="status" aria-busy="true" data-testid="config-carregando">
              <span className="sr-only">{t("Carregando o funil…")}</span>
              <EsqueletoDoPainelDoFunil />
            </div>
          ) : (
            <>
              <TabsContent value="etapas" className={cn("mt-0 flex min-h-0 flex-1 flex-col", aba !== "etapas" && "hidden")}>
                <AbaEtapas ctx={ctx} ativaKey={ativaKey} setAtivaKey={setAtivaKey} detalhe={detalhe} setDetalhe={setDetalhe} />
              </TabsContent>
              <TabsContent value="movimentacao" className="mt-0 min-h-0 flex-1 overflow-auto">
                <AbaMovimentacao ctx={ctx} erro={erroDeCampo} />
              </TabsContent>
              <TabsContent value="ganho-perda" className="mt-0 min-h-0 flex-1 overflow-auto">
                <AbaGanhoPerda ctx={ctx} />
              </TabsContent>
              <TabsContent value="campos" className="mt-0 min-h-0 flex-1 overflow-auto">
                <div className="rounded-[14px] border border-border bg-surface p-5 sm:px-6" data-testid="aba-campos">
                  <h3 className="font-[family-name:var(--font-sora)] text-[17px] font-semibold">{t("Campos do lead")}</h3>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-text-muted">
                    {t("Os campos personalizados pertencem à empresa. Escolha em quais funis e etapas cada campo aparece em Campos personalizados.")}
                  </p>
                  <Button
                    variant="secondary"
                    className="mt-4"
                    data-testid="abrir-campos"
                    disabled={abrindoCampos}
                    aria-busy={abrindoCampos}
                    onClick={() => (dirty ? setPendente({ tipo: "campos" }) : abrirCampos())}
                  >
                    {abrindoCampos ? t("Abrindo…") : t("Abrir Campos personalizados")}
                    {abrindoCampos ? <CircleNotch size={18} className="animate-spin" aria-hidden /> : <ArrowSquareOut size={18} aria-hidden />}
                  </Button>
                </div>
              </TabsContent>
            </>
          )}
        </Tabs>
      )}

      {/* ─── Seletor de funil ─── */}
      <SeletorDeFunil
        aberto={seletor}
        fechar={() => setSeletor(false)}
        funis={ativos}
        atual={funilId}
        escolher={trocarDeFunil}
        arquivados={arquivadosDaLista.length}
        abrirArquivados={() => {
          setSeletor(false);
          setArquivados(true);
        }}
      />

      <Dialog open={arquivados} onOpenChange={setArquivados}>
        <DialogContent className="max-w-[460px]" data-testid="funis-arquivados">
          <DialogHeader>
            <DialogTitle>{t("Funis arquivados")}</DialogTitle>
            <DialogDescription>{t("Restaurar devolve o funil à lista de ativos. Excluir de vez não pode ser desfeito.")}</DialogDescription>
          </DialogHeader>
          <div className="mt-3 max-h-[48vh] overflow-auto">
            {arquivadosDaLista.map((f) => (
              <div key={f.id} className="flex items-center gap-2 border-b border-border py-2 last:border-0">
                <span className="min-w-0 flex-1 truncate text-sm">{f.name}</span>
                <Button size="sm" variant="secondary" disabled={ocupadoDoFunil} carregando={ocupadoDoFunil} onClick={() => void operarNoFunil("restaurar", f)}>{t("Restaurar")}</Button>
                <Button size="sm" variant="ghost" aria-label={`${t("Excluir de vez")} ${f.name}`} disabled={ocupadoDoFunil} carregando={ocupadoDoFunil} onClick={() => { setArquivados(false); setExcluirNome(""); setParaExcluir(f); }}>
                  {t("Excluir de vez")}
                </Button>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      {/* ─── Arquivar / excluir o funil (imediato) ─── */}
      <Dialog open={arquivarFunil === "aviso"} onOpenChange={(a) => !a && setArquivarFunil(null)}>
        <DialogContent className="max-w-[460px]">
          <DialogHeader>
            <DialogTitle>{t("Alterações pendentes")}</DialogTitle>
            <DialogDescription>{t("Salve ou descarte as alterações antes de arquivar o funil.")}</DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-4"><Button onClick={() => setArquivarFunil(null)}>{t("Entendi")}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={arquivarFunil === "confirmar" && !!funilAtual} onOpenChange={(a) => !a && setArquivarFunil(null)}>
        <DialogContent className="max-w-[480px]" data-testid="arquivar-funil-modal">
          <DialogHeader>
            <DialogTitle>{t("Arquivar funil?")}</DialogTitle>
            <DialogDescription>
              {t("O funil")} <strong>{funilAtual?.name}</strong> {t("sairá da lista de ativos e deixará de receber novos leads. O histórico será preservado e você poderá restaurar o funil.")}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-5 gap-2 sm:items-center sm:justify-between sm:space-x-0">
            <Button variant="destructive" data-testid="funil-excluir" onClick={() => { setExcluirNome(""); setParaExcluir(funilAtual); setArquivarFunil(null); }}>{t("Excluir de vez")}</Button>
            <span className="flex gap-2">
              <Button variant="secondary" onClick={() => setArquivarFunil(null)}>{t("Cancelar")}</Button>
              <Button data-testid="funil-arquivar" disabled={ocupadoDoFunil} carregando={ocupadoDoFunil} onClick={() => funilAtual && void operarNoFunil("arquivar", funilAtual)}>{t("Arquivar")}</Button>
            </span>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={paraExcluir !== null} onOpenChange={(a) => !a && setParaExcluir(null)}>
        <DialogContent className="max-w-[480px]" data-testid="excluir-funil-modal">
          <DialogHeader>
            <DialogTitle>{t("Excluir funil de vez?")}</DialogTitle>
            <DialogDescription>
              {t("O funil")} <strong>{paraExcluir?.name}</strong>, {t("suas etapas e configurações serão apagados. Essa ação não pode ser desfeita; funil com leads é recusado — arquive-o.")}
            </DialogDescription>
          </DialogHeader>
          <label className="mt-4 block text-sm font-semibold" htmlFor="excluir-funil-nome">{t("Digite")} <strong>{paraExcluir?.name}</strong> {t("para confirmar")}</label>
          <Input id="excluir-funil-nome" autoComplete="off" value={excluirNome} onChange={(e) => setExcluirNome(e.target.value)} className="mt-1.5" />
          <DialogFooter className="mt-5 gap-2">
            <Button variant="secondary" onClick={() => setParaExcluir(null)}>{t("Cancelar")}</Button>
            <Button variant="destructive" data-testid="funil-excluir-confirmar" disabled={ocupadoDoFunil || excluirNome.trim() !== paraExcluir?.name.trim()} carregando={ocupadoDoFunil} onClick={() => paraExcluir && void operarNoFunil("excluir", paraExcluir)}>
              {t("Excluir de vez")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ─── Pendências ao trocar de funil ou sair para Campos ─── */}
      <Dialog open={pendente !== null} onOpenChange={(a) => !a && setPendente(null)}>
        <DialogContent className="max-w-[460px]" data-testid="pendencias-modal">
          <DialogHeader>
            <DialogTitle>{t("Alterações pendentes")}</DialogTitle>
            <DialogDescription>{t("Você tem alterações neste funil que ainda não foram salvas.")}</DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-5 flex-col gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setPendente(null)}>{t("Cancelar")}</Button>
            <Button
              variant="secondary"
              data-testid="pendencias-descartar"
              onClick={() => {
                const alvo = pendente;
                setPendente(null);
                if (alvo?.tipo === "funil") irParaFunil(alvo.id);
                else abrirCampos();
              }}
            >
              {pendente?.tipo === "funil" ? t("Descartar e trocar") : t("Descartar e abrir")}
            </Button>
            <Button
              data-testid="pendencias-salvar"
              onClick={async () => {
                const alvo = pendente;
                if (!(await gravar())) {
                  setPendente(null);
                  return;
                }
                setPendente(null);
                if (alvo?.tipo === "funil") irParaFunil(alvo.id);
                else abrirCampos();
              }}
            >
              {pendente?.tipo === "funil" ? t("Salvar e trocar") : t("Salvar e abrir")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function SeletorDeFunil({
  aberto,
  fechar,
  funis,
  atual,
  escolher,
  arquivados,
  abrirArquivados,
}: {
  aberto: boolean;
  fechar: () => void;
  funis: FunilDaLista[];
  atual: string | null;
  escolher: (id: string) => void;
  arquivados: number;
  abrirArquivados: () => void;
}) {
  const t = useT();
  const [busca, setBusca] = useState("");
  const campo = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (aberto) setBusca("");
  }, [aberto]);
  const lista = funis.filter((f) => normalizar(f.name).includes(normalizar(busca.trim())));
  return (
    <Dialog open={aberto} onOpenChange={(a) => !a && fechar()}>
      <DialogContent className="max-w-[460px]" data-testid="seletor-modal">
        <DialogHeader>
          <DialogTitle>{t("Selecionar funil")}</DialogTitle>
          <DialogDescription className="sr-only">{t("Escolha o funil que você quer configurar.")}</DialogDescription>
        </DialogHeader>
        <Input ref={campo} type="search" autoFocus aria-label={t("Buscar funil")} placeholder={t("Buscar funil")} value={busca} onChange={(e) => setBusca(e.target.value)} />
        <div className="mt-2 max-h-[48vh] overflow-auto" role="listbox" aria-label={t("Funis")}>
          {lista.length === 0 ? (
            <p className="p-3 text-sm text-text-muted">{t("Nenhum funil encontrado.")}</p>
          ) : (
            lista.map((f) => (
              <button
                key={f.id}
                type="button"
                role="option"
                aria-selected={f.id === atual}
                data-testid={`funil-${f.id}`}
                className="flex w-full items-center gap-3 rounded-[10px] p-3 text-left hover:bg-bg"
                onClick={() => escolher(f.id)}
              >
                <Kanban size={18} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{f.name}</span>
                  <small className="block text-xs text-text-muted">{f.etapas} {t("etapas")}</small>
                </span>
                {f.id === atual ? <Check size={18} aria-hidden /> : null}
              </button>
            ))
          )}
        </div>
        {arquivados > 0 ? (
          <button type="button" className="mt-1 flex w-full items-center gap-3 rounded-[10px] p-3 text-left text-sm hover:bg-bg" data-testid="abrir-arquivados" onClick={abrirArquivados}>
            <Archive size={18} aria-hidden />
            {t("Funis arquivados")} ({arquivados})
          </button>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
