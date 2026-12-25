"use client";

import { useState } from "react";
import { toast } from "sonner";

import { Carregando } from "@/components/carregamento/Carregando";
import {
  Grupo,
  PaginaDeConfiguracao,
  Painel,
} from "@/components/configuracoes/PaginaDeConfiguracao";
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
import { Combobox } from "@/components/ui/combobox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useTagDeIdioma } from "@/hooks/i18n/useLocaleDeData";
import { useT } from "@/hooks/i18n/useT";
import {
  useApiTokens,
  useCreateApiToken,
  useRevokeApiToken,
  type ApiTokenRow,
  type CreatedApiToken,
} from "@/hooks/team/useApiTokens";
import { copyToClipboard } from "@/lib/clipboard";
import { ENDERECO_DA_DOCUMENTACAO, type EscopoDePermissao } from "@/lib/api/escopos";
import { BookOpen, CaretDown, Key } from "@/lib/ui/icons";
import { cn } from "@/lib/utils";

import { AREAS, faltaNaChave, NIVEIS, resumoDasPermissoes } from "./permissoes";

/** Em dias, como a API recebe (1 a 365). Vazio: sem vencimento. */
const VALIDADES = [
  { dias: "30", rotulo: "30 dias" },
  { dias: "90", rotulo: "90 dias" },
  { dias: "180", rotulo: "180 dias" },
  { dias: "365", rotulo: "1 ano" },
  { dias: "", rotulo: "Sem vencimento" },
] as const;
const VALIDADE_PADRAO: string = "365";

export function ApiTokensClient() {
  const t = useT();
  const { data, isLoading, isError, refetch } = useApiTokens();
  const revoke = useRevokeApiToken();

  const [criando, setCriando] = useState(false);
  const [created, setCreated] = useState<CreatedApiToken | null>(null);
  const [aRevogar, setARevogar] = useState<ApiTokenRow | null>(null);
  // A hora da abertura: ler o relógio durante a renderização a tornaria impura.
  const [agora] = useState(() => Date.now());

  const tokens = data?.data ?? [];
  const venceu = (tok: ApiTokenRow) => !!tok.expires_at && Date.parse(tok.expires_at) < agora;
  const ativos = tokens.filter((tok) => !tok.revoked_at && !venceu(tok));
  const encerrados = tokens.filter((tok) => tok.revoked_at || venceu(tok));

  async function revogar() {
    if (!aRevogar) return;
    try {
      await revoke.mutateAsync(aRevogar.id);
      toast.success(t("Token revogado."));
      setARevogar(null);
    } catch {
      /* o hook já mostrou o erro */
    }
  }

  return (
    <PaginaDeConfiguracao
      titulo={t("API Tokens")}
      descricao={
        <>
          <p>
            {t(
              "Chaves para outro sistema conversar com o seu CRM. Cada integração deve ter a sua.",
            )}
          </p>
          <LinkDaDocumentacao className="mt-2" />
        </>
      }
      acao={
        <Button onClick={() => setCriando(true)} className="w-full shrink-0 sm:w-auto">
          {t("Criar token")}
        </Button>
      }
    >
      {isLoading ? (
        <Carregando rotulo={t("Carregando…")} />
      ) : isError ? (
        <Painel className="p-5 text-sm">
          <p>{t("Não consegui carregar os tokens.")}</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={() => void refetch()}>
            {t("Tentar de novo")}
          </Button>
        </Painel>
      ) : (
        <>
          <Grupo titulo={t("Em uso")}>
            {ativos.length === 0 ? (
              <Painel className="px-5 py-10 text-center">
                <Key size={28} aria-hidden className="mx-auto text-muted-foreground" />
                <p className="mt-3 text-sm font-semibold">{t("Nenhum token em uso.")}</p>
                <p className="mx-auto mt-1 max-w-[46ch] text-[13px] text-muted-foreground">
                  {t(
                    "Crie um quando for ligar outro sistema ao CRM. A chave aparece uma única vez.",
                  )}
                </p>
              </Painel>
            ) : (
              <Painel>
                {ativos.map((tok) => (
                  <LinhaDoToken key={tok.id} tok={tok}>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setARevogar(tok)}
                      aria-label={`${t("Revogar")}: ${tok.name}`}
                    >
                      {t("Revogar")}
                    </Button>
                  </LinhaDoToken>
                ))}
              </Painel>
            )}
          </Grupo>

          {encerrados.length > 0 && (
            <details className="group">
              <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 text-sm font-semibold [&::-webkit-details-marker]:hidden">
                <CaretDown size={14} aria-hidden className="-rotate-90 group-open:rotate-0" />
                {t("Revogados e vencidos")} ({encerrados.length})
              </summary>
              <Painel className="mt-2">
                {encerrados.map((tok) => (
                  <LinhaDoToken key={tok.id} tok={tok}>
                    <Badge variant="neutral">{t(tok.revoked_at ? "Revogado" : "Vencido")}</Badge>
                  </LinhaDoToken>
                ))}
              </Painel>
            </details>
          )}
        </>
      )}

      <CriarToken
        aberto={criando}
        aoFechar={() => setCriando(false)}
        aoCriar={(novo) => {
          setCriando(false);
          setCreated(novo);
        }}
      />

      <AlertDialog open={!!aRevogar} onOpenChange={(o) => !o && setARevogar(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("Revogar")} “{aRevogar?.name}”?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t(
                "O sistema que usa este token para de funcionar na hora. Não dá para desfazer: será preciso criar outro.",
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("Cancelar")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={revoke.isPending}
              carregando={revoke.isPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(e) => {
                e.preventDefault();
                void revogar();
              }}
            >
              {t("Revogar")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {created && <TokenCriado token={created} aoFechar={() => setCreated(null)} />}
    </PaginaDeConfiguracao>
  );
}

function LinkDaDocumentacao({ className }: { className?: string }) {
  const t = useT();
  return (
    <a
      href={ENDERECO_DA_DOCUMENTACAO}
      target="_blank"
      rel="noopener"
      className={cn(
        "inline-flex min-h-8 items-center gap-1.5 text-sm font-semibold text-(--ui-link) underline-offset-4 hover:underline",
        className,
      )}
    >
      <BookOpen size={18} aria-hidden />
      {t("Ver a documentação da API")}
      <span className="sr-only">{t("(abre em outra aba)")}</span>
    </a>
  );
}

/** A única vez que a chave aparece: clicar fora ou apertar Esc não pode jogá-la fora. */
function TokenCriado({ token, aoFechar }: { token: CreatedApiToken; aoFechar: () => void }) {
  const t = useT();
  const tag = useTagDeIdioma();
  const segura = (e: Event) => e.preventDefault();
  return (
    <Dialog open onOpenChange={(o) => !o && aoFechar()}>
      <DialogContent onInteractOutside={segura} onEscapeKeyDown={segura}>
        <DialogHeader>
          <DialogTitle>{t("Token criado")}</DialogTitle>
          <DialogDescription>
            {t(
              "Copie a chave agora. Depois de fechar esta janela, ninguém consegue vê-la de novo, nem a nossa equipe.",
            )}
          </DialogDescription>
        </DialogHeader>
        <code
          data-testid="chave-criada"
          className="block rounded-[10px] border bg-muted p-3 text-sm break-all"
        >
          {token.plaintext}
        </code>
        <ul className="list-disc space-y-1.5 pl-5 text-[13px] text-muted-foreground">
          <li>
            {t("Guarde num cofre de senhas ou na configuração protegida do sistema que vai usar.")}
          </li>
          <li>{t("Não cole em e-mail, chat, planilha nem no código do seu site.")}</li>
          <li>{t("Se perder ou vazar, revogue este token e crie outro.")}</li>
          <li>
            {token.expires_at
              ? `${t("Para de funcionar em")} ${new Date(token.expires_at).toLocaleDateString(tag)}. ${t("Crie o próximo antes disso.")}`
              : t("Não vence. Vale até você revogar.")}
          </li>
        </ul>
        <LinkDaDocumentacao />
        <DialogFooter>
          <Button variant="outline" onClick={aoFechar}>
            {t("Já guardei, fechar")}
          </Button>
          <Button
            type="button"
            onClick={() => {
              void copyToClipboard(token.plaintext).then((ok) => {
                if (ok) toast.success(t("Token copiado."));
                else toast.error(t("Não foi possível copiar — selecione o token acima."));
              });
            }}
          >
            {t("Copiar token")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function LinhaDoToken({ tok, children }: { tok: ApiTokenRow; children: React.ReactNode }) {
  const t = useT();
  const tag = useTagDeIdioma();
  const dia = (iso: string) => new Date(iso).toLocaleDateString(tag);
  return (
    <div className="flex items-start justify-between gap-4 px-5 py-4">
      <div className="min-w-0">
        <p className="flex flex-wrap items-baseline gap-x-2 text-sm font-semibold">
          <span className="min-w-0 break-words">{tok.name}</span>
          <code className="text-xs font-normal text-muted-foreground">{tok.prefix}…</code>
        </p>
        <p className="mt-1 text-[13px] text-muted-foreground" title={tok.scopes.join(", ")}>
          {resumoDasPermissoes(tok.scopes, t)}
        </p>
        <p className="mt-1 text-[13px] text-muted-foreground">
          {tok.last_used_at ? `${t("Último uso em")} ${dia(tok.last_used_at)}` : t("Nunca usado")} ·{" "}
          {tok.expires_at ? `${t("Vence em")} ${dia(tok.expires_at)}` : t("Sem vencimento")}
        </p>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function CriarToken({
  aberto,
  aoFechar,
  aoCriar,
}: {
  aberto: boolean;
  aoFechar: () => void;
  aoCriar: (novo: CreatedApiToken) => void;
}) {
  const t = useT();
  const create = useCreateApiToken();
  const [name, setName] = useState("");
  const [nivel, setNivel] = useState<(typeof NIVEIS)[number]["id"]>("");
  const [escopos, setEscopos] = useState<EscopoDePermissao[]>([]);
  const [dias, setDias] = useState(VALIDADE_PADRAO);
  // O aviso só aparece depois de tentar: antes disso a pessoa ainda está marcando.
  const [tentou, setTentou] = useState(false);
  const falta = faltaNaChave(escopos, nivel, t);

  async function criar(e: React.FormEvent) {
    e.preventDefault();
    if (falta) {
      setTentou(true);
      return;
    }
    try {
      const res = await create.mutateAsync({
        name,
        scopes: nivel ? [...escopos, nivel] : escopos,
        expires_in_days: dias ? Number(dias) : undefined,
      });
      setName("");
      setNivel("");
      setEscopos([]);
      setDias(VALIDADE_PADRAO);
      setTentou(false);
      aoCriar(res.data);
    } catch {
      /* o hook já mostrou o erro */
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && aoFechar()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("Criar novo token")}</DialogTitle>
          <DialogDescription>
            {t(
              "O token é a senha que outro sistema usa para entrar no CRM da sua empresa. Quem tiver a chave faz tudo o que você marcar aqui.",
            )}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={criar} className="flex flex-col gap-5">
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_220px]">
            <div className="space-y-2">
              <Label htmlFor="t-name">{t("Nome")}</Label>
              <Input
                id="t-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t("Ex.: Site da empresa")}
                minLength={2}
                maxLength={100}
                required
                aria-describedby="t-name-ajuda"
              />
              <p id="t-name-ajuda" className="text-xs text-muted-foreground">
                {t(
                  "Diga qual sistema vai usar. É por este nome que você o reconhece na hora de revogar.",
                )}
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="t-exp">{t("Validade")}</Label>
              <Combobox
                id="t-exp"
                value={dias}
                onValueChange={setDias}
                placeholder={t("Validade")}
                aria-describedby="t-exp-ajuda"
                options={VALIDADES.map((v) => ({ value: v.dias, label: t(v.rotulo) }))}
              />
              <p id="t-exp-ajuda" className="text-xs text-muted-foreground">
                {dias
                  ? t("No fim do prazo a integração para. Crie o próximo token antes.")
                  : t("Vale até você revogar. Use só se não puder trocar a chave.")}
              </p>
            </div>
          </div>

          <fieldset>
            <legend className="mb-2 text-sm font-semibold">{t("O que ele pode fazer")}</legend>
            <p className="mb-2 text-[13px] text-muted-foreground">
              {t(
                "Marque só o que a integração precisa. As permissões não mudam depois: para trocar, crie outro token.",
              )}
            </p>
            <Painel>
              {AREAS.map((area) => (
                <div
                  key={area.titulo}
                  className="grid gap-2 px-4 py-3 @lg:grid-cols-[180px_minmax(0,1fr)] @lg:gap-6"
                >
                  <div>
                    <p className="text-sm font-semibold">{t(area.titulo)}</p>
                    {area.ajuda && (
                      <p className="mt-0.5 text-xs text-muted-foreground">{t(area.ajuda)}</p>
                    )}
                  </div>
                  <div>
                    {area.permissoes.map((p) => (
                      <label
                        key={p.id}
                        className="flex min-h-8 cursor-pointer items-start gap-2.5 py-1 text-sm"
                      >
                        <input
                          type="checkbox"
                          className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
                          checked={escopos.includes(p.id)}
                          onChange={(e) =>
                            setEscopos((atual) =>
                              e.target.checked ? [...atual, p.id] : atual.filter((x) => x !== p.id),
                            )
                          }
                        />
                        {t(p.rotulo)}
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </Painel>
          </fieldset>

          <fieldset>
            <legend className="mb-2 text-sm font-semibold">{t("Nível de acesso")}</legend>
            <Painel>
              {NIVEIS.map((n) => (
                <label key={n.id} className="flex cursor-pointer items-start gap-3 px-4 py-3">
                  <input
                    type="radio"
                    name="t-nivel"
                    className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
                    checked={nivel === n.id}
                    onChange={() => setNivel(n.id)}
                  />
                  <span>
                    <span className="block text-sm font-semibold">{t(n.rotulo)}</span>
                    <span className="block text-xs text-muted-foreground">{t(n.ajuda)}</span>
                  </span>
                </label>
              ))}
            </Painel>
          </fieldset>

          {tentou && falta && (
            <p role="alert" className="text-sm font-medium text-destructive">
              {falta}
            </p>
          )}

          <p className="text-[13px] text-muted-foreground">
            {t("A chave aparece uma única vez, no próximo passo.")}
          </p>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={aoFechar}>
              {t("Cancelar")}
            </Button>
            <Button type="submit" disabled={create.isPending} carregando={create.isPending}>
              {t("Criar token")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
