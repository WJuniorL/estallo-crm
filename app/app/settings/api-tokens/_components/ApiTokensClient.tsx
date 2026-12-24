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
import { CaretDown, Key } from "@/lib/ui/icons";

import { AREAS, NIVEIS, resumoDasPermissoes } from "./permissoes";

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
      descricao={t("Chaves para outro sistema conversar com o seu CRM. Cada integração deve ter a sua.")}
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

      <Dialog open={!!created} onOpenChange={(o) => !o && setCreated(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("Token criado")}</DialogTitle>
            <DialogDescription>
              {t("Copie e guarde agora — não conseguiremos exibir novamente.")}
            </DialogDescription>
          </DialogHeader>
          {created ? (
            <code className="block rounded-[10px] border bg-muted p-3 text-sm break-all">
              {created.plaintext}
            </code>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreated(null)}>
              {t("Fechar")}
            </Button>
            <Button
              type="button"
              onClick={() => {
                void copyToClipboard(created?.plaintext ?? "").then((ok) => {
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
    </PaginaDeConfiguracao>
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
  const [nivel, setNivel] = useState("");
  const [escopos, setEscopos] = useState<string[]>([]);
  const [dias, setDias] = useState("");

  async function criar(e: React.FormEvent) {
    e.preventDefault();
    if (escopos.length === 0) {
      toast.error(t("Marque ao menos uma permissão."));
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
      setDias("");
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
              "Marque só o que a integração precisa. A chave aparece uma única vez, no próximo passo.",
            )}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={criar} className="flex flex-col gap-5">
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_180px]">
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
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="t-exp">{t("Vence em quantos dias")}</Label>
              <Input
                id="t-exp"
                type="number"
                min={1}
                max={365}
                value={dias}
                onChange={(e) => setDias(e.target.value)}
                placeholder={t("Sem vencimento")}
              />
            </div>
          </div>

          <fieldset>
            <legend className="mb-2 text-sm font-semibold">{t("O que ele pode fazer")}</legend>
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
