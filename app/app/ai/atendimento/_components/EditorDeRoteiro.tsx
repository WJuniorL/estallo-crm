"use client";

import Link from "next/link";
import { useRouter } from "@/hooks/navegacao/useRouter";
import { useEffect, useMemo, useState } from "react";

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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useT } from "@/hooks/i18n/useT";
import {
  useAlterarRoteiro,
  useApagarRoteiro,
  usePublicarRoteiro,
  useRoteiros,
  type RoteiroCompleto,
} from "@/hooks/roteiros/useRoteiros";
import {
  EXPIRA_EM_HORAS_PADRAO,
  MAX_TENTATIVAS_PADRAO,
  TIPOS_DE_CAMPO,
  roteiroSchema,
  type AoFinalizar,
  type Passo,
  type Pergunta,
  type Roteiro,
} from "@/lib/roteiros/schema";
import { CaretDown, CaretLeft, CaretUp, Plus, Trash } from "@/lib/ui/icons";

const ROTULO_DO_TIPO: Record<(typeof TIPOS_DE_CAMPO)[number], string> = {
  text: "Texto",
  number: "Número",
  date: "Data",
  boolean: "Sim ou não",
  select: "Escolha de uma lista",
  cpf: "CPF",
};

const ROTULO_DO_STATUS: Record<string, string> = {
  draft: "Rascunho",
  active: "Ativo",
  disabled: "Desativado",
};

const novoId = () => `p${Math.random().toString(36).slice(2, 8)}`;

/** "Cidade natal" → "cidade_natal": a chave do campo sai do rótulo enquanto a pessoa não a escolhe. */
function chaveDoRotulo(rotulo: string): string {
  const base = rotulo
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);
  return /^[a-z]/.test(base) ? base : base === "" ? "" : `campo_${base}`.slice(0, 60);
}

export function EditorDeRoteiro({
  inicial,
  canWrite,
}: {
  inicial: RoteiroCompleto;
  canWrite: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const alterar = useAlterarRoteiro(inicial.id);
  const publicar = usePublicarRoteiro(inicial.id);
  const apagar = useApagarRoteiro();
  const { data: todos } = useRoteiros();

  const [nome, setNome] = useState(inicial.name);
  const [roteiro, setRoteiro] = useState<Roteiro>(() => {
    const lido = roteiroSchema.safeParse(inicial.draft);
    return lido.success
      ? lido.data
      : { passos: [], max_tentativas_pergunta: MAX_TENTATIVAS_PADRAO };
  });
  const [status, setStatus] = useState(inicial.status);
  const [temVersao, setTemVersao] = useState(inicial.active_version_id !== null);
  const [sujo, setSujo] = useState(false);
  const [confirmaApagar, setConfirmaApagar] = useState(false);
  const [erros, setErros] = useState<string[]>([]);
  const [gatilho, setGatilho] = useState("");

  useEffect(() => {
    if (!sujo) return;
    const aviso = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", aviso);
    return () => window.removeEventListener("beforeunload", aviso);
  }, [sujo]);

  const mudar = (fn: (r: Roteiro) => Roteiro) => {
    setRoteiro((r) => fn(r));
    setSujo(true);
  };
  const mudarPasso = (i: number, patch: Partial<Pergunta> | Partial<Passo>) =>
    mudar((r) => ({
      ...r,
      passos: r.passos.map((p, j) => (j === i ? ({ ...p, ...patch } as Passo) : p)),
    }));
  const mover = (i: number, d: -1 | 1) =>
    mudar((r) => {
      const passos = [...r.passos];
      const alvo = passos[i + d];
      if (!alvo) return r;
      passos[i + d] = passos[i]!;
      passos[i] = alvo;
      return { ...r, passos };
    });

  const outros = useMemo(
    () => (todos ?? []).filter((r) => r.id !== inicial.id),
    [todos, inicial.id],
  );
  const somentePerguntas = roteiro.passos.filter((p): p is Pergunta => p.tipo === "pergunta");
  const ocupado = alterar.isPending || publicar.isPending;

  async function salvar(): Promise<boolean> {
    const lido = roteiroSchema.safeParse(roteiro);
    if (!lido.success) {
      setErros(lido.error.issues.map((i) => `${i.path.join(" › ") || t("Roteiro")}: ${i.message}`));
      return false;
    }
    setErros([]);
    try {
      await alterar.mutateAsync({ name: nome.trim(), draft: lido.data });
      setSujo(false);
      return true;
    } catch {
      return false;
    }
  }

  async function salvarEPublicar() {
    if (!(await salvar())) return;
    try {
      await publicar.mutateAsync();
      setStatus("active");
      setTemVersao(true);
    } catch (err) {
      const detalhes = (err as { details?: { errors?: Array<{ message: string }> } })?.details
        ?.errors;
      if (detalhes?.length) setErros(detalhes.map((e) => e.message));
    }
  }

  async function ligarDesligar() {
    const proximo = status === "active" ? "disabled" : "active";
    await alterar.mutateAsync({ status: proximo }).then(() => setStatus(proximo));
  }

  const fim: AoFinalizar = roteiro.ao_finalizar ?? { tipo: "nada" };
  const desabilitado = !canWrite || ocupado;

  return (
    <div
      data-margem-estavel=""
      className="mx-auto flex w-full max-w-[1040px] flex-col gap-5 pb-10"
      data-testid="editor-de-roteiro"
    >
      <div className="flex flex-wrap items-center gap-3">
        <Link
          href="/app/ai/atendimento"
          className="inline-flex items-center gap-1 text-sm text-text-muted hover:text-text"
          onClick={(e) => {
            if (sujo && !window.confirm(t("Há alterações sem salvar. Sair mesmo assim?")))
              e.preventDefault();
          }}
        >
          <CaretLeft size={14} aria-hidden /> {t("Roteiros")}
        </Link>
        <Badge variant={status === "active" ? "success" : "neutral"}>
          {t(ROTULO_DO_STATUS[status] ?? status)}
        </Badge>
        {sujo && <span className="text-xs text-text-muted">{t("Alterações sem salvar")}</span>}
      </div>

      <div className="space-y-2">
        <Label htmlFor="roteiro-nome-editor">{t("Nome do roteiro")}</Label>
        <Input
          id="roteiro-nome-editor"
          value={nome}
          onChange={(e) => (setNome(e.target.value), setSujo(true))}
          maxLength={120}
          disabled={desabilitado}
        />
      </div>

      <Card className="space-y-3 p-4">
        <div>
          <h2 className="font-medium">{t("Quando começa")}</h2>
          <p className="text-sm text-text-muted">
            {t(
              "Quando a mensagem do cliente tiver uma destas palavras, o roteiro começa sozinho. Ele também pode começar por uma intenção em IA › Roteadores.",
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(roteiro.gatilhos ?? []).map((g) => (
            <Badge key={g} variant="outline" className="gap-1">
              {g}
              {canWrite && (
                <button
                  type="button"
                  aria-label={`${t("Remover")} ${g}`}
                  className="text-text-muted hover:text-text"
                  onClick={() =>
                    mudar((r) => ({ ...r, gatilhos: (r.gatilhos ?? []).filter((x) => x !== g) }))
                  }
                >
                  ×
                </button>
              )}
            </Badge>
          ))}
        </div>
        {canWrite && (
          <div className="flex gap-2">
            <Input
              value={gatilho}
              onChange={(e) => setGatilho(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                const v = gatilho.trim();
                if (v && !(roteiro.gatilhos ?? []).includes(v))
                  mudar((r) => ({ ...r, gatilhos: [...(r.gatilhos ?? []), v] }));
                setGatilho("");
              }}
              placeholder={t("Escreva uma palavra e tecle Enter")}
              maxLength={60}
              aria-label={t("Palavra que começa o roteiro")}
            />
          </div>
        )}
      </Card>

      <section className="space-y-3" aria-label={t("Passos do roteiro")}>
        <div className="flex items-end justify-between gap-2">
          <div>
            <h2 className="font-medium">{t("Passos")}</h2>
            <p className="text-sm text-text-muted">
              {t("A IA segue esta ordem, uma pergunta por vez.")}
            </p>
          </div>
        </div>

        {roteiro.passos.length === 0 && (
          <Card className="p-6 text-center text-sm text-text-muted">
            {t("Nenhum passo ainda. Adicione a primeira pergunta.")}
          </Card>
        )}

        <ol className="flex flex-col gap-3">
          {roteiro.passos.map((p, i) => (
            <li key={p.id}>
              <Card className="space-y-3 p-4" data-testid={`passo-${i + 1}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">
                    {i + 1}. {p.tipo === "pergunta" ? t("Pergunta") : t("Skill")}
                  </span>
                  {canWrite && (
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={t("Subir")}
                        disabled={i === 0}
                        onClick={() => mover(i, -1)}
                      >
                        <CaretUp aria-hidden />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={t("Descer")}
                        disabled={i === roteiro.passos.length - 1}
                        onClick={() => mover(i, 1)}
                      >
                        <CaretDown aria-hidden />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={t("Remover passo")}
                        onClick={() =>
                          mudar((r) => ({ ...r, passos: r.passos.filter((_, j) => j !== i) }))
                        }
                      >
                        <Trash aria-hidden />
                      </Button>
                    </div>
                  )}
                </div>

                {p.tipo === "skill" ? (
                  <div className="space-y-2">
                    <Label htmlFor={`skill-${p.id}`}>{t("Nome da skill")}</Label>
                    <Input
                      id={`skill-${p.id}`}
                      value={p.skill_name}
                      onChange={(e) => mudarPasso(i, { skill_name: e.target.value })}
                      maxLength={80}
                      disabled={desabilitado}
                    />
                  </div>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor={`rotulo-${p.id}`}>{t("O que perguntar")}</Label>
                      <Input
                        id={`rotulo-${p.id}`}
                        value={p.label}
                        onChange={(e) => {
                          const label = e.target.value;
                          const automatica = p.key === "" || p.key === chaveDoRotulo(p.label);
                          mudarPasso(i, {
                            label,
                            ...(automatica ? { key: chaveDoRotulo(label) } : {}),
                          });
                        }}
                        placeholder={t("Ex.: Cidade")}
                        maxLength={80}
                        disabled={desabilitado}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor={`chave-${p.id}`}>{t("Campo onde guardar")}</Label>
                      <Input
                        id={`chave-${p.id}`}
                        value={p.key}
                        onChange={(e) => mudarPasso(i, { key: e.target.value })}
                        className="font-mono text-sm"
                        maxLength={60}
                        disabled={desabilitado}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>{t("Tipo da resposta")}</Label>
                      <Select
                        value={p.type}
                        onValueChange={(v) => mudarPasso(i, { type: v as Pergunta["type"] })}
                        disabled={desabilitado}
                      >
                        <SelectTrigger aria-label={t("Tipo da resposta")}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {TIPOS_DE_CAMPO.map((tipo) => (
                            <SelectItem key={tipo} value={tipo}>
                              {t(ROTULO_DO_TIPO[tipo])}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="flex flex-col justify-end gap-2">
                      <label className="flex items-center justify-between gap-2 text-sm">
                        {t("Obrigatória")}
                        <Switch
                          checked={p.required}
                          onCheckedChange={(v) => mudarPasso(i, { required: v })}
                          disabled={desabilitado}
                        />
                      </label>
                      <label className="flex items-center justify-between gap-2 text-sm">
                        {t("O cliente pode corrigir")}
                        <Switch
                          checked={p.permite_correcao}
                          onCheckedChange={(v) => mudarPasso(i, { permite_correcao: v })}
                          disabled={desabilitado}
                        />
                      </label>
                    </div>
                    {p.type === "select" && (
                      <div className="space-y-2 sm:col-span-2">
                        <Label htmlFor={`opcoes-${p.id}`}>{t("Opções (uma por linha)")}</Label>
                        <Textarea
                          id={`opcoes-${p.id}`}
                          value={(p.options ?? []).join("\n")}
                          onChange={(e) =>
                            mudarPasso(i, {
                              options: e.target.value
                                .split("\n")
                                .map((o) => o.trim())
                                .filter(Boolean),
                            })
                          }
                          rows={3}
                          disabled={desabilitado}
                        />
                      </div>
                    )}
                    <div className="space-y-2 sm:col-span-2">
                      <Label htmlFor={`pergunta-${p.id}`}>{t("Texto sugerido (opcional)")}</Label>
                      <Textarea
                        id={`pergunta-${p.id}`}
                        value={p.question ?? ""}
                        onChange={(e) =>
                          mudarPasso(i, {
                            question: e.target.value === "" ? undefined : e.target.value,
                          })
                        }
                        rows={2}
                        maxLength={400}
                        placeholder={t("A IA pode reescrever com as palavras dela.")}
                        disabled={desabilitado}
                      />
                    </div>
                  </div>
                )}
              </Card>
            </li>
          ))}
        </ol>

        {canWrite && (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                mudar((r) => ({
                  ...r,
                  passos: [
                    ...r.passos,
                    {
                      id: novoId(),
                      tipo: "pergunta",
                      key: "",
                      label: "",
                      type: "text",
                      required: true,
                      permite_correcao: true,
                    },
                  ],
                }))
              }
              data-testid="passo-adicionar-pergunta"
            >
              <Plus aria-hidden /> {t("Adicionar pergunta")}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                mudar((r) => ({
                  ...r,
                  passos: [...r.passos, { id: novoId(), tipo: "skill", skill_name: "" }],
                }))
              }
            >
              <Plus aria-hidden /> {t("Adicionar skill")}
            </Button>
          </div>
        )}
      </section>

      <Card className="space-y-3 p-4">
        <div>
          <h2 className="font-medium">{t("Ao concluir")}</h2>
          <p className="text-sm text-text-muted">
            {t("O que acontece quando todas as perguntas foram respondidas ou encerradas.")}
          </p>
        </div>
        <Select
          value={fim.tipo}
          onValueChange={(v) => {
            const tipo = v as AoFinalizar["tipo"];
            mudar((r) => ({
              ...r,
              ao_finalizar:
                tipo === "nada"
                  ? { tipo: "nada" }
                  : tipo === "ia"
                    ? { tipo: "ia" }
                    : tipo === "skill"
                      ? { tipo: "skill", skill_name: "" }
                      : { tipo: "proximo_fluxo", fluxo: outros[0]?.id ?? "" },
            }));
          }}
          disabled={desabilitado}
        >
          <SelectTrigger aria-label={t("Ao concluir")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="nada">{t("Nada — seguir o atendimento normal")}</SelectItem>
            <SelectItem value="ia">{t("Orientar a IA")}</SelectItem>
            <SelectItem value="skill">{t("Chamar uma skill")}</SelectItem>
            <SelectItem value="proximo_fluxo">{t("Começar outro roteiro")}</SelectItem>
          </SelectContent>
        </Select>
        {fim.tipo === "ia" && (
          <Textarea
            value={fim.prompt ?? ""}
            onChange={(e) =>
              mudar((r) => ({ ...r, ao_finalizar: { tipo: "ia", prompt: e.target.value } }))
            }
            rows={3}
            maxLength={1000}
            placeholder={t("O que a IA deve fazer agora que o roteiro terminou?")}
            aria-label={t("Orientação para a IA")}
            disabled={desabilitado}
          />
        )}
        {fim.tipo === "skill" && (
          <Input
            value={fim.skill_name}
            onChange={(e) =>
              mudar((r) => ({ ...r, ao_finalizar: { tipo: "skill", skill_name: e.target.value } }))
            }
            placeholder={t("Nome da skill")}
            aria-label={t("Nome da skill")}
            disabled={desabilitado}
          />
        )}
        {fim.tipo === "proximo_fluxo" && (
          <Select
            value={fim.fluxo}
            onValueChange={(v) =>
              mudar((r) => ({ ...r, ao_finalizar: { tipo: "proximo_fluxo", fluxo: v } }))
            }
            disabled={desabilitado}
          >
            <SelectTrigger aria-label={t("Próximo roteiro")}>
              <SelectValue placeholder={t("Escolha o roteiro")} />
            </SelectTrigger>
            <SelectContent>
              {outros.map((o) => (
                <SelectItem key={o.id} value={o.id}>
                  {o.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Card>

      <Card className="space-y-3 p-4">
        <h2 className="font-medium">{t("Ajustes")}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="max-tentativas">
              {t("Vezes que a mesma pergunta pode ficar sem resposta")}
            </Label>
            <Input
              id="max-tentativas"
              type="number"
              min={1}
              max={10}
              value={roteiro.max_tentativas_pergunta}
              onChange={(e) =>
                mudar((r) => ({
                  ...r,
                  max_tentativas_pergunta: Math.min(10, Math.max(1, Number(e.target.value) || 1)),
                }))
              }
              disabled={desabilitado}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="expira-horas">
              {t("Horas sem mensagem do cliente até o roteiro expirar")}
            </Label>
            <Input
              id="expira-horas"
              type="number"
              min={1}
              max={720}
              value={roteiro.expira_em_horas ?? EXPIRA_EM_HORAS_PADRAO}
              onChange={(e) =>
                mudar((r) => ({
                  ...r,
                  expira_em_horas: Math.min(720, Math.max(1, Number(e.target.value) || 1)),
                }))
              }
              disabled={desabilitado}
            />
          </div>
        </div>
        <label className="flex items-center justify-between gap-2 text-sm">
          {t("Pode recomeçar para quem já concluiu")}
          <Switch
            checked={roteiro.pode_recomecar === true}
            onCheckedChange={(v) => mudar((r) => ({ ...r, pode_recomecar: v }))}
            disabled={desabilitado}
          />
        </label>
      </Card>

      {erros.length > 0 && (
        <div
          role="alert"
          className="rounded-md border border-error-fg/40 bg-error-bg p-3 text-sm text-error-fg"
          data-testid="roteiro-erros"
        >
          <ul className="list-disc space-y-1 pl-5">
            {erros.map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
        </div>
      )}

      {canWrite && (
        <div className="sticky bottom-0 -mx-4 flex flex-wrap items-center justify-between gap-2 border-t border-border bg-surface/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
          <Button
            type="button"
            variant="ghost"
            onClick={() => setConfirmaApagar(true)}
            disabled={ocupado}
            carregando={ocupado}
          >
            <Trash aria-hidden /> {t("Apagar")}
          </Button>
          <div className="flex flex-wrap gap-2">
            {temVersao && !sujo && (
              <Button
                type="button"
                variant="outline"
                onClick={() => void ligarDesligar()}
                disabled={ocupado}
                carregando={ocupado}
              >
                {status === "active" ? t("Desativar") : t("Ativar")}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              onClick={() => void salvar()}
              disabled={ocupado || !sujo}
              carregando={ocupado}
              data-testid="roteiro-salvar"
            >
              {t("Salvar rascunho")}
            </Button>
            <Button
              type="button"
              onClick={() => void salvarEPublicar()}
              disabled={ocupado || (somentePerguntas.length === 0 && roteiro.passos.length === 0)}
              carregando={ocupado}
              data-testid="roteiro-publicar"
            >
              {publicar.isPending ? t("Publicando…") : t("Publicar")}
            </Button>
          </div>
        </div>
      )}

      <AlertDialog open={confirmaApagar} onOpenChange={setConfirmaApagar}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("Apagar este roteiro?")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t(
                "As versões e o histórico de execuções dele também somem. Os dados que os clientes já responderam ficam no cadastro de cada um.",
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("Cancelar")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() =>
                apagar.mutate(inicial.id, { onSuccess: () => router.push("/app/ai/atendimento") })
              }
            >
              {t("Apagar")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
