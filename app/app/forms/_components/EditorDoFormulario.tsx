"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, type MouseEvent } from "react";
import { toast } from "sonner";

import { PaginaDeConfiguracao } from "@/components/configuracoes/PaginaDeConfiguracao";
import { showApiError } from "@/components/feedback/ApiErrorToast";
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
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useForm, useSaveForm } from "@/hooks/forms/useForms";
import { useT } from "@/hooks/i18n/useT";
import { useRouter } from "@/hooks/navegacao/useRouter";
import { ApiError } from "@/lib/api/types";
import {
  comChavesFinais,
  formularioNovo,
  formularioSchema,
  type ConfigDoForm,
  type Formulario,
  type FormularioInput,
} from "@/lib/forms/definicao";
import { FloppyDisk, ShareNetwork, WarningOctagon } from "@/lib/ui/icons";

import { AbaAparencia } from "./AbaAparencia";
import { AbaAposEnvio } from "./AbaAposEnvio";
import { AbaCampos } from "./AbaCampos";
import { AbaDestino } from "./AbaDestino";
import { AbaEnvios } from "./AbaEnvios";
import { CompartilharFormulario } from "./CompartilharFormulario";

export type Aba = "destino" | "campos" | "aparencia" | "apos" | "envios";
export interface Problema {
  path: (string | number)[];
  message: string;
}

/** O que cada aba recebe. `erro(...)` devolve a mensagem daquele campo, já traduzida. */
export interface PropsDaAba {
  form: FormularioInput;
  mudar: (parte: Partial<FormularioInput>) => void;
  mudarConfig: (parte: Partial<ConfigDoForm>) => void;
  erro: (...path: (string | number)[]) => string | undefined;
}

function abaDoProblema(path: Problema["path"]): Aba | null {
  if (path[0] === "fields") return "campos";
  if (path[0] === "pipeline_id" || path[0] === "stage_id") return "destino";
  if (path[0] !== "config") return null;
  if (path[1] === "apos") return "apos";
  return path[1] === "textos" || path[1] === "estilo" ? "aparencia" : "destino";
}

/** O problema da aba que vem antes; o nome fica acima de todas. O Zod devolve na ordem dele, não na da tela. */
function primeiroNaTela(problemas: Problema[]): Problema {
  const ordem: Array<Aba | null> = [null, "destino", "campos", "aparencia", "apos"];
  return problemas.toSorted((a, b) => ordem.indexOf(abaDoProblema(a.path)) - ordem.indexOf(abaDoProblema(b.path)))[0]!;
}

const paraEdicao = ({ name, is_active, pipeline_id, stage_id, fields, config }: Formulario): FormularioInput => ({
  name, is_active, pipeline_id, stage_id, fields, config,
});

export function EditorDoFormulario({ id }: { id: string | null }) {
  const t = useT();
  const { data, isLoading, isError } = useForm(id);
  if (!id) return <Editor inicial={null} />;
  if (data) return <Editor key={data.id} inicial={data} />;
  return (
    <PaginaDeConfiguracao
      titulo={t("Formulário")}
      descricao=""
      acima={{ href: "/app/forms", rotulo: t("Formulários") }}
    >
      {isLoading && !isError ? (
        <Skeleton className="h-96 w-full rounded-[14px]" />
      ) : (
        <div className="space-y-3 rounded-[14px] border bg-card p-8 text-center">
          <p className="text-sm">{t("Este formulário não existe mais.")}</p>
          <Button asChild variant="secondary">
            <Link href="/app/forms">{t("Ver formulários")}</Link>
          </Button>
        </div>
      )}
    </PaginaDeConfiguracao>
  );
}

function Editor({ inicial }: { inicial: Formulario | null }) {
  const t = useT();
  const router = useRouter();
  const salvar = useSaveForm();
  const abaDaUrl = useSearchParams().get("aba") as Aba | null;
  // O que está no banco. Muda ao salvar; a tela não é remontada, então nada do que está aberto se perde.
  const [gravado, setGravado] = useState<Formulario | null>(inicial);
  const [form, setForm] = useState<FormularioInput>(() => (inicial ? paraEdicao(inicial) : formularioNovo()));
  const [limpo, setLimpo] = useState(() => JSON.stringify(form));
  const [logoUrl, setLogoUrl] = useState<string | null>(inicial?.logo_url ?? null);
  const [aba, setAba] = useState<Aba>(abaDaUrl && (abaDaUrl !== "envios" || inicial) ? abaDaUrl : "destino");
  const [tentou, setTentou] = useState(false);
  const [doServidor, setDoServidor] = useState<Problema[]>([]);
  const [campoAberto, setCampoAberto] = useState<string | null>(null);
  const [compartilhar, setCompartilhar] = useState(false);
  const [saida, setSaida] = useState<string | null>(null);
  const sujo = JSON.stringify(form) !== limpo;

  const chavesGravadas = useMemo(() => new Set(gravado?.fields.map((c) => c.key) ?? []), [gravado]);
  // Depois da primeira tentativa a tela confere a cada mudança: o vermelho some assim que se resolve.
  const problemas = useMemo<Problema[]>(() => {
    if (!tentou) return [];
    const lido = formularioSchema.safeParse(form);
    return [...(lido.success ? [] : (lido.error.issues as Problema[])), ...doServidor];
  }, [doServidor, form, tentou]);

  const mudar = (parte: Partial<FormularioInput>) => {
    setForm((f) => ({ ...f, ...parte }));
    setDoServidor([]);
  };
  const props: PropsDaAba = {
    form,
    mudar,
    mudarConfig: (parte) => mudar({ config: { ...form.config, ...parte } }),
    erro: (...path) => {
      const achado = problemas.find((p) => p.path.length === path.length && p.path.every((x, i) => x === path[i]));
      return achado && t(achado.message);
    },
  };

  useEffect(() => {
    if (!sujo) return;
    const avisar = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [sujo]);

  function abrir(nova: Aba) {
    setAba(nova);
    window.history.replaceState(null, "", `${window.location.pathname}?aba=${nova}`);
  }

  function levarAo(problema: Problema, f: FormularioInput) {
    const destino = abaDoProblema(problema.path);
    if (destino) abrir(destino);
    const [raiz, indice] = problema.path;
    const campo = raiz === "fields" && typeof indice === "number" ? f.fields[indice] : null;
    if (campo) setCampoAberto(campo.key);
    const mensagem = t(problema.message);
    toast.error(campo?.label ? `“${campo.label}”: ${mensagem}` : mensagem);
    if (!destino) document.getElementById("form-nome")?.focus();
  }

  async function gravar() {
    setTentou(true);
    setDoServidor([]);
    const pronto = { ...form, name: form.name.trim(), fields: comChavesFinais(form.fields, chavesGravadas) };
    setForm(pronto);
    // Campo novo troca a chave provisória pela definitiva ao salvar: o que estava aberto continua aberto.
    const indiceAberto = form.fields.findIndex((c) => c.key === campoAberto);
    if (indiceAberto >= 0) setCampoAberto(pronto.fields[indiceAberto]!.key);
    const lido = formularioSchema.safeParse(pronto);
    if (!lido.success) return levarAo(primeiroNaTela(lido.error.issues as Problema[]), pronto);
    try {
      const salvo = await salvar.mutateAsync({ id: gravado?.id ?? null, input: lido.data });
      const novo = paraEdicao(salvo);
      setGravado(salvo);
      setForm(novo);
      setLimpo(JSON.stringify(novo));
      setLogoUrl(salvo.logo_url);
      setTentou(false);
      if (!gravado) window.history.replaceState(null, "", `/app/forms/${salvo.id}?aba=${aba}`);
      toast.success(t("Formulário salvo."));
      setCompartilhar(true);
    } catch (err) {
      const lista = err instanceof ApiError ? (err.details?.problemas as Problema[] | undefined) : undefined;
      if (!lista?.length) return showApiError(err);
      setDoServidor(lista);
      levarAo(primeiroNaTela(lista), pronto);
    }
  }

  /** Link desta página (voltar, trilha) com mudança por salvar: pergunta antes de sair. */
  function segurarSaida(e: MouseEvent) {
    const link = (e.target as HTMLElement).closest?.("a[href]");
    if (!sujo || !link || link.getAttribute("target") === "_blank" || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    e.stopPropagation();
    setSaida(link.getAttribute("href"));
  }

  const comProblema = new Set(problemas.map((p) => abaDoProblema(p.path)));
  const abas: Array<{ id: Aba; rotulo: string }> = [
    { id: "destino", rotulo: t("Destino") },
    { id: "campos", rotulo: `${t("Campos")} (${form.fields.length})` },
    { id: "aparencia", rotulo: t("Aparência") },
    { id: "apos", rotulo: t("Após o envio") },
    ...(gravado ? [{ id: "envios" as const, rotulo: t("Envios") }] : []),
  ];
  const erroDoNome = props.erro("name");

  return (
    <div className="contents" onClickCapture={segurarSaida}>
      <PaginaDeConfiguracao
        larga
        titulo={gravado ? gravado.name : t("Novo formulário")}
        descricao={sujo ? t("Há mudanças não salvas.") : ""}
        acima={{ href: "/app/forms", rotulo: t("Formulários") }}
        acao={
          <>
            {gravado && (
              <Button variant="secondary" onClick={() => setCompartilhar(true)}>
                <ShareNetwork /> {t("Compartilhar")}
              </Button>
            )}
            <Button onClick={() => void gravar()} disabled={salvar.isPending} carregando={salvar.isPending}>
              {!salvar.isPending && <FloppyDisk />} {salvar.isPending ? t("Salvando…") : t("Salvar")}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4 pb-10">
          <div className="flex flex-col gap-4 rounded-[14px] border bg-card p-5 sm:flex-row sm:items-start sm:justify-between">
            <div className="w-full max-w-md space-y-1.5">
              <Label htmlFor="form-nome">{t("Nome do formulário")}</Label>
              <Input
                id="form-nome"
                value={form.name}
                maxLength={120}
                placeholder={t("Ex.: Contato do site")}
                aria-invalid={erroDoNome ? true : undefined}
                aria-describedby="form-nome-ajuda"
                onChange={(e) => mudar({ name: e.target.value })}
              />
              <p id="form-nome-ajuda" className={erroDoNome ? "text-[13px] text-error-fg" : "text-[13px] text-muted-foreground"}>
                {erroDoNome ?? t("Nome de uso interno, não aparece para o visitante.")}
              </p>
            </div>
            <div className="flex items-center gap-3 sm:pt-7">
              <Switch id="form-ativo" checked={form.is_active} onCheckedChange={(v) => mudar({ is_active: v })} />
              <Label htmlFor="form-ativo">{form.is_active ? t("Ativo") : t("Pausado")}</Label>
            </div>
          </div>

          <Tabs value={aba} onValueChange={(v) => abrir(v as Aba)}>
            <TabsList className="w-full">
              {abas.map((a) => (
                <TabsTrigger key={a.id} value={a.id} className="gap-1.5">
                  {a.rotulo}
                  {comProblema.has(a.id) && (
                    <WarningOctagon size={16} weight="fill" className="text-error" aria-label={t("Há algo para corrigir nesta aba")} />
                  )}
                </TabsTrigger>
              ))}
            </TabsList>
            <TabsContent value="destino">
              <AbaDestino {...props} />
            </TabsContent>
            <TabsContent value="campos">
              <AbaCampos {...props} logoUrl={logoUrl} chavesGravadas={chavesGravadas} aberto={campoAberto} setAberto={setCampoAberto} aoContinuar={() => abrir("aparencia")} />
            </TabsContent>
            <TabsContent value="aparencia">
              <AbaAparencia {...props} logoUrl={logoUrl} aoTrocarLogo={setLogoUrl} aoContinuar={() => abrir("apos")} />
            </TabsContent>
            <TabsContent value="apos">
              <AbaAposEnvio {...props} />
            </TabsContent>
            {gravado && (
              <TabsContent value="envios">
                <AbaEnvios form={gravado} />
              </TabsContent>
            )}
          </Tabs>
        </div>
      </PaginaDeConfiguracao>

      <CompartilharFormulario form={compartilhar ? gravado : null} onOpenChange={setCompartilhar} />
      <AlertDialog open={saida !== null} onOpenChange={(o) => !o && setSaida(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("Sair sem salvar?")}</AlertDialogTitle>
            <AlertDialogDescription>{t("O que você mudou neste formulário será perdido.")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("Continuar editando")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => saida && router.push(saida)}>{t("Sair sem salvar")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
