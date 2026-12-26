"use client";

import { useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useT } from "@/hooks/i18n/useT";
import { DEFAULT_APP_NAME } from "@/lib/branding";
import { estiloDoTema, INFO_DO_TIPO, type ConfigDoForm, type EstiloDoForm } from "@/lib/forms/definicao";
import { contraste, TEMAS_DO_FORMULARIO, temaPorId, type CoresDoFormulario } from "@/lib/forms/temas";
import { ArrowCounterClockwise, ArrowRight, Check, Trash, UploadSimple, Warning } from "@/lib/ui/icons";
import { cn } from "@/lib/utils";

import { MensagemDeErro } from "./AbaDestino";
import { ComPrevia } from "./ComPrevia";
import type { PropsDaAba } from "./EditorDoFormulario";

type Props = PropsDaAba & {
  logoUrl: string | null;
  aoTrocarLogo: (url: string | null) => void;
  aoContinuar: () => void;
};

export function AbaAparencia({ aoContinuar, ...props }: Props) {
  const t = useT();
  return (
    <ComPrevia form={props.form} logoUrl={props.logoUrl}>
      <Tabs defaultValue="textos" className="rounded-[14px] border bg-card p-5">
        <TabsList className="w-full">
          <TabsTrigger value="textos">{t("Textos")}</TabsTrigger>
          <TabsTrigger value="estilo">{t("Estilo")}</TabsTrigger>
        </TabsList>
        <TabsContent value="textos" className="mt-5">
          <Textos {...props} />
        </TabsContent>
        <TabsContent value="estilo" className="mt-5">
          <Estilo {...props} />
        </TabsContent>
      </Tabs>
      <div className="mt-6 flex justify-end">
        <Button type="button" variant="secondary" onClick={aoContinuar}>
          {t("Continuar para Após o envio")} <ArrowRight />
        </Button>
      </div>
    </ComPrevia>
  );
}

function Textos({ form, mudar, mudarConfig, erro }: Omit<Props, "aoContinuar">) {
  const t = useT();
  const { textos } = form.config;
  const texto = (parte: Partial<ConfigDoForm["textos"]>) => mudarConfig({ textos: { ...textos, ...parte } });
  const campo = (i: number, parte: { label?: string; placeholder?: string }) =>
    mudar({ fields: form.fields.map((c, j) => (j === i ? { ...c, ...parte } : c)) });
  return (
    <div className="space-y-5">
      <div className="space-y-1.5">
        <Label htmlFor="form-titulo">{t("Título")}</Label>
        <Input id="form-titulo" value={textos.titulo} maxLength={120} onChange={(e) => texto({ titulo: e.target.value })} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="form-subtitulo">{t("Subtítulo")}</Label>
        <Textarea id="form-subtitulo" rows={2} value={textos.subtitulo} maxLength={400} onChange={(e) => texto({ subtitulo: e.target.value })} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="form-botao">{t("Texto do botão")}</Label>
        <Input
          id="form-botao"
          value={textos.botao}
          maxLength={60}
          aria-invalid={erro("config", "textos", "botao") ? true : undefined}
          onChange={(e) => texto({ botao: e.target.value })}
        />
        <MensagemDeErro>{erro("config", "textos", "botao")}</MensagemDeErro>
      </div>
      <div className="space-y-4 border-t pt-5">
        <h3 className="text-sm font-semibold">{t("Textos dos campos")}</h3>
        {form.fields.map((c, i) => {
          if (c.type === "hidden") return null;
          const semExemplo = ["checkbox", "radio", "nps", "birthdate", "phone"].includes(c.type);
          const problema = erro("fields", i, "label") ?? erro("fields", i, "key");
          return (
            <div key={c.key} className="grid gap-2 sm:grid-cols-2">
              <div>
                <Input
                  value={c.label}
                  maxLength={120}
                  aria-label={`${t("Rótulo do campo")} ${i + 1}`}
                  aria-invalid={problema ? true : undefined}
                  onChange={(e) => campo(i, { label: e.target.value })}
                />
                <MensagemDeErro>{problema}</MensagemDeErro>
              </div>
              {semExemplo ? (
                <p className="self-center text-[13px] text-muted-foreground">{t(INFO_DO_TIPO[c.type].nome)}</p>
              ) : (
                <Input
                  value={c.placeholder}
                  maxLength={120}
                  placeholder={t("Sem texto de exemplo")}
                  aria-label={`${t("Exemplo do campo")} ${i + 1}`}
                  onChange={(e) => campo(i, { placeholder: e.target.value })}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

const CORES: Array<{ id: keyof CoresDoFormulario; nome: string }> = [
  { id: "botao", nome: "Botão / principal" },
  { id: "fundo", nome: "Fundo" },
  { id: "texto", nome: "Texto" },
  { id: "rotulos", nome: "Rótulos" },
  { id: "bordas", nome: "Bordas" },
  { id: "destaque", nome: "Destaque" },
];
const FONTES = [
  { value: "manrope", label: "Manrope" },
  { value: "sora", label: "Sora" },
  { value: "serifada", label: "Serifada" },
  { value: "sistema", label: "Do sistema" },
];
const SOMBRAS = [
  { value: "nenhuma", label: "Sem sombra" },
  { value: "leve", label: "Leve" },
  { value: "media", label: "Média" },
  { value: "forte", label: "Forte" },
];
const BOTOES = [
  { value: "preenchido", label: "Preenchido" },
  { value: "contorno", label: "Contorno" },
];

function Estilo({ form, mudarConfig, erro, logoUrl, aoTrocarLogo }: Omit<Props, "aoContinuar">) {
  const t = useT();
  const { estilo } = form.config;
  const mudar = (parte: Partial<EstiloDoForm>) => mudarConfig({ estilo: { ...estilo, ...parte } });
  const { cores } = estilo;
  const validas = Object.values(cores).every((c) => /^#[0-9a-f]{6}$/i.test(c));
  const poucoContraste =
    validas &&
    (contraste(cores.texto, cores.fundo) < 4.5 ||
      contraste(cores.rotulos, cores.fundo) < 4.5 ||
      (estilo.botao === "contorno" && contraste(cores.botao, cores.fundo) < 4.5));

  return (
    <div className="space-y-7">
      <Secao titulo={t("Temas prontos")} ajuda={t("Escolha um ponto de partida. Cores, fontes e cantos mudam juntos, e você ajusta cada um abaixo.")}>
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {TEMAS_DO_FORMULARIO.map((tema) => {
            const atual = estilo.tema === tema.id;
            return (
              <button
                key={tema.id}
                type="button"
                aria-pressed={atual}
                onClick={() => mudar(estiloDoTema(tema.id, estilo))}
                className={cn("flex flex-col overflow-hidden rounded-lg border text-left", atual && "border-(--color-interaction-border) ring-2 ring-(--color-interaction-border)")}
              >
                <span aria-hidden className="flex w-full items-center gap-2 px-3 py-4" style={{ background: tema.cores.fundo }}>
                  <span className="text-lg leading-none font-bold" style={{ color: tema.cores.texto }}>
                    Aa
                  </span>
                  <span className="h-6 min-w-0 flex-1 border" style={{ borderColor: tema.cores.bordas, borderRadius: tema.raio / 2 }} />
                  <span className="h-6 w-8" style={{ background: tema.cores.botao, borderRadius: tema.raio / 2 }} />
                </span>
                <span className="flex w-full items-center gap-1 border-t px-3 py-2 text-[13px] font-medium">
                  {t(tema.nome)} {atual && <Check size={14} aria-hidden />}
                </span>
              </button>
            );
          })}
        </div>
      </Secao>

      <Secao titulo={t("Logo")} ajuda={t("Fica acima do título. Prefira um PNG sem fundo, que combina com qualquer cor.")}>
        <Logo
          url={logoUrl}
          aoTrocar={(caminho, url) => {
            mudar({ logo: caminho });
            aoTrocarLogo(url);
          }}
        />
        <MensagemDeErro>{erro("config", "estilo", "logo")}</MensagemDeErro>
      </Secao>

      <Secao
        titulo={t("Cores")}
        acao={
          <Button type="button" variant="secondary" size="sm" onClick={() => mudar({ cores: { ...temaPorId(estilo.tema).cores } })}>
            <ArrowCounterClockwise /> {t("Restaurar")}
          </Button>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          {CORES.map((cor) => {
            const { id } = cor;
            const problema = erro("config", "estilo", "cores", id);
            return (
              <div key={id} className="space-y-1.5">
                <Label htmlFor={`cor-${id}`}>{t(cor.nome)}</Label>
                <div className="flex gap-2">
                  <input
                    type="color"
                    aria-label={`${t("Escolher cor")}: ${t(cor.nome)}`}
                    value={/^#[0-9a-f]{6}$/i.test(cores[id]) ? cores[id] : "#000000"}
                    onChange={(e) => mudar({ cores: { ...cores, [id]: e.target.value } })}
                    className="h-10 min-h-11 w-12 shrink-0 cursor-pointer rounded-md border bg-transparent p-1 lg:min-h-0"
                  />
                  <Input
                    id={`cor-${id}`}
                    value={cores[id]}
                    maxLength={7}
                    className="font-mono"
                    aria-invalid={problema ? true : undefined}
                    onChange={(e) => mudar({ cores: { ...cores, [id]: e.target.value } })}
                  />
                </div>
                <MensagemDeErro>{problema}</MensagemDeErro>
              </div>
            );
          })}
        </div>
        {poucoContraste && (
          <p className="mt-3 flex items-start gap-2 text-[13px] text-warning-fg">
            <Warning size={16} aria-hidden className="mt-0.5 shrink-0" />
            {t("O texto está com pouco contraste sobre o fundo e pode ficar difícil de ler.")}
          </p>
        )}
      </Secao>

      <Secao titulo={t("Formato")}>
        <div className="grid gap-5 sm:grid-cols-2">
          <Regua id="raio" nome={t("Arredondamento")} valor={estilo.raio} min={0} max={24} aoMudar={(raio) => mudar({ raio })} />
          <Regua id="largura" nome={t("Largura máxima")} valor={estilo.largura} min={320} max={800} passo={10} aoMudar={(largura) => mudar({ largura })} />
          <Escolha id="fonte" nome={t("Fonte do texto")} valor={estilo.fonte} opcoes={FONTES} aoMudar={(v) => mudar({ fonte: v as EstiloDoForm["fonte"] })} />
          <Escolha id="fonte-titulo" nome={t("Fonte do título")} valor={estilo.fonte_titulo} opcoes={FONTES} aoMudar={(v) => mudar({ fonte_titulo: v as EstiloDoForm["fonte"] })} />
          <Regua id="tamanho-titulo" nome={t("Tamanho do título")} valor={estilo.tamanho_titulo} min={16} max={40} aoMudar={(tamanho_titulo) => mudar({ tamanho_titulo })} />
          <Escolha id="sombra" nome={t("Sombra do cartão")} valor={estilo.sombra} opcoes={SOMBRAS} aoMudar={(v) => mudar({ sombra: v as EstiloDoForm["sombra"] })} />
          <Escolha id="estilo-botao" nome={t("Estilo do botão")} valor={estilo.botao} opcoes={BOTOES} aoMudar={(v) => mudar({ botao: v as EstiloDoForm["botao"] })} />
        </div>
      </Secao>

      <Secao titulo={t("Acabamento")}>
        <div className="divide-y">
          <Chave id="botao-largo" nome={t("Botão na largura inteira")} ajuda={t("Ocupa toda a linha e fica mais fácil de tocar no celular.")} valor={estilo.botao_largo} aoMudar={(botao_largo) => mudar({ botao_largo })} />
          <Chave id="seta" nome={t("Seta no botão")} valor={estilo.seta} aoMudar={(seta) => mudar({ seta })} />
          <Chave id="icones" nome={t("Ícone no começo do campo")} valor={estilo.icones} aoMudar={(icones) => mudar({ icones })} />
          <Chave id="creditos" nome={t("Exibir “Feito com {marca}”").replace("{marca}", DEFAULT_APP_NAME)} valor={estilo.creditos} aoMudar={(creditos) => mudar({ creditos })} />
        </div>
      </Secao>
    </div>
  );
}

function Secao({ titulo, ajuda, acao, children }: { titulo: string; ajuda?: string; acao?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={titulo}>
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold">{titulo}</h3>
          {ajuda && <p className="mt-1 text-[13px] leading-5 text-muted-foreground">{ajuda}</p>}
        </div>
        {acao}
      </div>
      {children}
    </section>
  );
}

function Regua({ id, nome, valor, min, max, passo = 1, aoMudar }: { id: string; nome: string; valor: number; min: number; max: number; passo?: number; aoMudar: (v: number) => void }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={`regua-${id}`} className="tabular-nums">
        {nome} · {valor}px
      </Label>
      <input
        id={`regua-${id}`}
        type="range"
        min={min}
        max={max}
        step={passo}
        value={valor}
        aria-valuetext={`${valor}px`}
        onChange={(e) => aoMudar(Number(e.target.value))}
        className="block h-10 w-full cursor-pointer accent-(--color-accent)"
      />
    </div>
  );
}

function Escolha({ id, nome, valor, opcoes, aoMudar }: { id: string; nome: string; valor: string; opcoes: Array<{ value: string; label: string }>; aoMudar: (v: string) => void }) {
  const t = useT();
  return (
    <div className="space-y-1.5">
      <Label htmlFor={`escolha-${id}`}>{nome}</Label>
      <Select value={valor} onValueChange={aoMudar}>
        <SelectTrigger id={`escolha-${id}`}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {opcoes.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {t(o.label)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function Chave({ id, nome, ajuda, valor, aoMudar }: { id: string; nome: string; ajuda?: string; valor: boolean; aoMudar: (v: boolean) => void }) {
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <div>
        <Label htmlFor={`chave-${id}`}>{nome}</Label>
        {ajuda && <p className="mt-1 text-[13px] text-muted-foreground">{ajuda}</p>}
      </div>
      <Switch id={`chave-${id}`} checked={valor} onCheckedChange={aoMudar} />
    </div>
  );
}

function Logo({ url, aoTrocar }: { url: string | null; aoTrocar: (caminho: string | null, url: string | null) => void }) {
  const t = useT();
  const arquivo = useRef<HTMLInputElement>(null);
  const [enviando, setEnviando] = useState(false);

  async function enviar(file: File) {
    if (file.size > 512 * 1024) return toast.error(t("A logo precisa ter até 512 KB."));
    setEnviando(true);
    try {
      const corpo = new FormData();
      corpo.set("file", file);
      const resposta = await fetch("/api/v1/forms/logo", { method: "POST", body: corpo });
      const json = await resposta.json().catch(() => null);
      if (!resposta.ok) toast.error(json?.error?.message ?? t("Não foi possível salvar a logo. Tente novamente."));
      else aoTrocar(json.data.caminho, json.data.url);
    } catch {
      toast.error(t("Não foi possível salvar a logo. Tente novamente."));
    } finally {
      setEnviando(false);
      if (arquivo.current) arquivo.current.value = "";
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      {url && (
        // eslint-disable-next-line @next/next/no-img-element -- imagem do Storage, tamanho livre
        <img src={url} alt={t("Logo atual")} className="h-12 max-w-40 rounded-md border object-contain p-1" />
      )}
      <input
        ref={arquivo}
        type="file"
        accept="image/png,image/jpeg"
        className="sr-only"
        tabIndex={-1}
        aria-label={t("Enviar a logo da marca")}
        onChange={(e) => e.target.files?.[0] && void enviar(e.target.files[0])}
      />
      <Button type="button" variant="outline" className={cn("border-dashed", !url && "w-full")} disabled={enviando} carregando={enviando} onClick={() => arquivo.current?.click()}>
        {!enviando && <UploadSimple />} {enviando ? t("Enviando…") : url ? t("Trocar logo") : t("Enviar a logo da marca")}
      </Button>
      {url && (
        <Button type="button" variant="ghost" onClick={() => aoTrocar(null, null)}>
          <Trash /> {t("Remover")}
        </Button>
      )}
    </div>
  );
}
