"use client";

import { useLocaleDeData } from "@/hooks/i18n/useLocaleDeData";

import { useT } from "@/hooks/i18n/useT";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { toast } from "sonner";
import { apiClient } from "@/lib/api/client";
import { CaretDown, CaretUp, ChatCircle, DotsThree, PencilSimple, Trash, UserMinus } from "@/lib/ui/icons";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ChipDeEtiqueta } from "@/components/tags/ChipDeEtiqueta";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useActiveOrg } from "@/hooks/auth/AuthProvider";
import { useUnmarkPersonalContactById } from "@/hooks/contacts/usePersonalContact";
import { ROLE_RANK } from "@/lib/auth/types";
import { formatValorDoNegocio, MOEDA_PADRAO } from "@/lib/money";
import { rotuloDoUltimoGanho } from "@/lib/contacts/ultimo-ganho";
import { useDeleteContact, mensagemDeBloqueioPorVinculo } from "@/hooks/contacts/useDeleteContact";
import type { ContactOrderBy } from "@/lib/schemas/contacts";
import type { Contact } from "@/lib/types/contacts";
import { rotuloDoContato } from "@/lib/contacts/rotulo-do-contato";
import { phoneForDisplay } from "@/lib/channels/phone-variants";
import { useConversaNovaComEscolhaDeCanal } from "@/components/channels/SeletorDeCanalParaConversa";
import { EditContactDialog } from "@/components/contacts/EditContactDialog";

interface Props {
  contacts: Contact[];
  orderBy: ContactOrderBy;
  orderDir: "asc" | "desc";
  onSort: (column: ContactOrderBy) => void;
  /** Seleção para as ações em massa. Ausente, a coluna de marcação não aparece. */
  selecao?: {
    marcados: ReadonlySet<string>;
    alternar: (id: string) => void;
    alternarTodos: (marcar: boolean) => void;
  };
}

function displayName(c: Contact, t: (texto: string) => string = (texto) => texto): string {
  return rotuloDoContato(c, t);
}

function SortableHead({
  label,
  column,
  orderBy,
  orderDir,
  onSort,
  className,
}: {
  label: string;
  column: ContactOrderBy;
  orderBy: ContactOrderBy;
  orderDir: "asc" | "desc";
  onSort: (column: ContactOrderBy) => void;
  className?: string;
}) {
  const active = orderBy === column;
  const muted = "text-muted-foreground";
  const emphasis = "text-foreground";

  return (
    <TableHead className={className}>
      <button
        type="button"
        onClick={() => onSort(column)}
        className="inline-flex max-w-full items-center gap-1 whitespace-nowrap font-medium hover:text-foreground"
        aria-sort={active ? (orderDir === "asc" ? "ascending" : "descending") : "none"}
      >
        {label}
        <span className="inline-flex flex-col -space-y-1" aria-hidden>
          <CaretUp
            size={12}
            weight="bold"
            className={active && orderDir === "asc" ? emphasis : muted}
          />
          <CaretDown
            size={12}
            weight="bold"
            className={active && orderDir === "desc" ? emphasis : muted}
          />
        </span>
      </button>
    </TableHead>
  );
}

export function ContactsTable({ contacts, orderBy, orderDir, onSort, selecao }: Props) {
  const localeDaData = useLocaleDeData();
  const t = useT();
  const clientesLigado = useActiveOrg()?.cliente_pela_agenda === true;
  const del = useDeleteContact();
  const desmarcarPessoal = useUnmarkPersonalContactById();
  const orgAtiva = useActiveOrg();
  // Gerente e dono desmarcam pessoal — a mesma regra da ficha do contato.
  const podeDesmarcarPessoal = Boolean(orgAtiva?.role && ROLE_RANK[orgAtiva.role] >= ROLE_RANK.manager);
  const moeda = orgAtiva?.currency ?? MOEDA_PADRAO;
  const [alvo, setAlvo] = useState<Contact | null>(null);
  // Issue #2715 — editar pela linha, sem abrir a ficha. Sem customFieldDefs:
  // o contrato do diálogo some a seção de campos do funil, e o caminho rápido
  // coexiste com o completo (quem precisa dos campos abre a ficha, como hoje).
  const [contatoEmEdicao, setContatoEmEdicao] = useState<Contact | null>(null);
  const router = useRouter();
  const qc = useQueryClient();
  // Issue #2382 — seletor de canal ao INICIAR a conversa. O diálogo é o retorno
  // do hook (nulo quando não há o que escolher), e o que acontece depois de
  // abrir é daqui: invalidar a lista e navegar para o inbox.
  const {
    iniciarConversa: abrirConversa,
    abrindo,
    seletor: seletorDeCanal,
  } = useConversaNovaComEscolhaDeCanal({
    aoAbrir: async (conversationId) => {
      await qc.invalidateQueries({ queryKey: ["contacts"] });
      router.push(`/app/inbox?id=${conversationId}`);
    },
  });

  // Pré-checagem da exclusão (issue #1925): o diálogo "Excluir contato?" avisa
  // que a Agenda vai barrar ANTES do clique, com a MESMA contagem que o 409
  // usa (rota `contacts/[id]/vinculos`). Consulta só quando há alvo — uma
  // contagem por linha da lista seria N requisições para ver a tabela.
  // Se a prévia falhar, nada trava: sem ela o 409 continua barando e a frase
  // do erro já nomeia o vínculo.
  const alvoId = alvo?.id ?? null;
  const vinculos = useQuery({
    queryKey: ["contato-vinculos-para-excluir", alvoId],
    enabled: alvoId !== null,
    retry: false,
    queryFn: async () => {
      if (!alvoId) return { vinculos: [], por_tabela: {} };
      const corpo = await apiClient.get<{
        data?: { vinculos: string[]; por_tabela: Record<string, number> };
      }>(`/api/v1/contacts/${alvoId}/vinculos`);
      // O MESMO formato do `error.details` do 409: a frase da tela é uma só,
      // servida pela mesma função dos dois caminhos.
      return corpo.data ?? { vinculos: [], por_tabela: {} };
    },
  });
  const avisoDeVinculo = alvo ? mensagemDeBloqueioPorVinculo(vinculos.data, t) : null;

  async function iniciarConversa(c: Contact) {
    if (!c.phone_number || abrindo) return;
    // O hook decide se há escolha (issue #2382) e faz o POST; quem decide o
    // destino depois é `aoAbrir`, declarado acima.
    await abrirConversa({ contact_id: c.id, phone_number: c.phone_number });
  }

  async function confirmarExclusao() {
    if (!alvo) return;
    try {
      await del.mutateAsync(alvo.id);
      toast.success(t("Contato excluído."));
      setAlvo(null);
    } catch {
      // hook handles toast
    }
  }

  return (
    <>
    <Table className="table-fixed min-w-[1092px]">
      {/* Larguras FIXAS: o conteúdo nunca mexe nas colunas (filtro, ordenação, nome longo). O que não cabe vira reticências. */}
      <colgroup>
        {selecao && <col className="w-10" />}
        <col className="w-48" />
        <col className="w-32" />
        <col className="w-42" />
        <col className="w-30" />
        <col className="w-34" />
        <col className="w-32" />
        <col className="w-33" />
        <col className="w-12" />
      </colgroup>
      <TableHeader>
        <TableRow>
          {selecao && (
            <TableHead className="w-12">
              <input
                type="checkbox"
                className="size-4 cursor-pointer accent-primary"
                aria-label={t("Selecionar todos desta página")}
                data-testid="contatos-marcar-pagina"
                checked={contacts.length > 0 && contacts.every((c) => selecao.marcados.has(c.id))}
                ref={(el) => {
                  if (el)
                    el.indeterminate =
                      contacts.some((c) => selecao.marcados.has(c.id)) &&
                      !contacts.every((c) => selecao.marcados.has(c.id));
                }}
                onChange={(e) => selecao.alternarTodos(e.target.checked)}
              />
            </TableHead>
          )}
          <SortableHead
            label={t("Nome")}
            column="display_name"
            orderBy={orderBy}
            orderDir={orderDir}
            onSort={onSort}
          />
          <TableHead>{t("Email")}</TableHead>
          <TableHead>{t("Telefone")}</TableHead>
          <TableHead>{t("Tags")}</TableHead>
          <SortableHead
            label={t("Valor já gasto")}
            column="won_total_cents"
            orderBy={orderBy}
            orderDir={orderDir}
            onSort={onSort}
          />
          <SortableHead
            label={t("Ticket médio")}
            column="won_avg_cents"
            orderBy={orderBy}
            orderDir={orderDir}
            onSort={onSort}
          />
          <SortableHead
            label={t("Último ganho")}
            column="last_won_at"
            orderBy={orderBy}
            orderDir={orderDir}
            onSort={onSort}
          />
          <TableHead>
            <span className="sr-only">{t("Ações")}</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {contacts.map((c) => (
          <TableRow
            key={c.id}
            className="cursor-pointer"
            data-state={selecao?.marcados.has(c.id) ? "selected" : undefined}
          >
            {selecao && (
              <TableCell className="w-10">
                <input
                  type="checkbox"
                  className="size-4 cursor-pointer accent-primary"
                  aria-label={`${t("Selecionar")} ${displayName(c)}`}
                  data-testid={`contatos-marcar-${c.id}`}
                  checked={selecao.marcados.has(c.id)}
                  onChange={() => selecao.alternar(c.id)}
                />
              </TableCell>
            )}
            <TableCell className="font-medium">
              <div className="flex min-w-0 items-center gap-2">
                <Link
                  href={`/app/contacts/${c.id}`}
                  className="min-w-0 truncate hover:underline"
                  title={displayName(c)}
                >
                  {displayName(c)}
                </Link>
                {/* O que a coluna Status mostrava continua à vista, ao lado do nome, só quando há o que dizer ("Ativo" era o estado comum e saiu). */}
                {c.is_anonymized && <Badge variant="destructive" className="shrink-0">{t("Anonimizado")}</Badge>}
                {c.is_blocked && <Badge variant="warning" className="shrink-0">{t("Bloqueado")}</Badge>}
                {/*
                  Selo "Pessoal" lido da COLUNA, nunca da etiqueta (critério 5):
                  etiqueta se edita, coluna não.
                */}
                {c.is_personal && <Badge variant="secondary" className="shrink-0">{t("Pessoal")}</Badge>}
                {/*
                  Lê a COLUNA, nunca a tag, e só com a regra ligada: a tag
                  `cliente` é removível à mão e pelo PATCH (que substitui `tags`
                  por inteiro), e um selo que some porque alguém editou
                  etiquetas mentiria sobre um fato. Desligada, a coluna está
                  congelada e o selo mentiria do outro lado.
                */}
                {clientesLigado && c.first_service_at && (
                  <Badge variant="secondary" className="shrink-0">{t("Cliente")}</Badge>
                )}
              </div>
            </TableCell>
            <TableCell className="text-muted-foreground">
              <span className="block truncate" title={c.email ?? undefined}>
                {c.email ?? "—"}
              </span>
            </TableCell>
            <TableCell className="text-muted-foreground">
              <span className="block truncate">
                {c.phone_number ? phoneForDisplay(c.phone_number) : "—"}
              </span>
            </TableCell>
            <TableCell>
              {c.tags.length === 0 ? (
                <span className="text-muted-foreground text-xs">—</span>
              ) : (
                <div className="flex items-center gap-1 overflow-hidden" title={c.tags.join(", ")}>
                  {c.tags.slice(0, 2).map((tag) => (
                    <ChipDeEtiqueta key={tag} tag={tag} entidade="contact" className="min-w-0 max-w-[3.5rem] truncate" />
                  ))}
                  {c.tags.length > 2 && (
                    <span className="shrink-0 text-xs text-muted-foreground">+{c.tags.length - 2}</span>
                  )}
                </div>
              )}
            </TableCell>
            <TableCell className="text-muted-foreground">
              <span className="block truncate">{formatValorDoNegocio(c.won_total_cents ?? 0, moeda)}</span>
            </TableCell>
            <TableCell className="text-muted-foreground">
              <span className="block truncate">
                {c.won_avg_cents === null || c.won_avg_cents === undefined ? "—" : formatValorDoNegocio(c.won_avg_cents, moeda)}
              </span>
            </TableCell>
            <TableCell className="text-muted-foreground">
              <span className="block truncate" title={c.last_won_at ? format(new Date(c.last_won_at), "dd/MM/yyyy", { locale: localeDaData }) : undefined}>
                {rotuloDoUltimoGanho(c.last_won_at, t)}
              </span>
            </TableCell>
            <TableCell>
              {/* Ações da linha num menu "⋯": as mesmas três, com as mesmas condições, e mais espaço para os dados. */}
              <div className="flex items-center justify-end">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      title={t("Ações")}
                      aria-label={`${t("Ações")} ${displayName(c, t)}`}
                    >
                      <DotsThree size={20} weight="bold" aria-hidden />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {c.conversa ? (
                      <DropdownMenuItem asChild>
                        <Link
                          href={`/app/inbox?id=${c.conversa.id}`}
                          aria-label={`${t("Abrir conversa com")} ${displayName(c, t)} ${t("no Inbox")}`}
                        >
                          <ChatCircle size={16} weight="regular" aria-hidden />
                          {t("Abrir conversa no Inbox")}
                          {c.conversa.unread > 0 && (
                            <span className="sr-only">{c.conversa.unread} {t("sem ler")}</span>
                          )}
                        </Link>
                      </DropdownMenuItem>
                    ) : c.phone_number ? (
                      <DropdownMenuItem
                        disabled={abrindo}
                        aria-label={`${t("Iniciar conversa com")} ${displayName(c, t)} ${t("no Inbox")}`}
                        onSelect={() => void iniciarConversa(c)}
                      >
                        <ChatCircle size={16} weight="regular" aria-hidden />
                        {t("Iniciar conversa no Inbox")}
                      </DropdownMenuItem>
                    ) : null}
                    {/* Issue #2715 — atalho de edição na linha: o MESMO diálogo da ficha (EditContactDialog), sem formulário novo. A lista já é invalidada pelo useUpdateContact (["contacts"]).
                        Anonimizado não ganha "Editar", como na ficha: o servidor recusa com lgpd_anonymization_irreversible. */}
                    {!c.is_anonymized && (
                      <DropdownMenuItem
                        aria-label={`${t("Editar contato")} ${displayName(c)}`}
                        onSelect={() => setContatoEmEdicao(c)}
                      >
                        <PencilSimple size={16} weight="regular" aria-hidden />
                        {t("Editar contato")}
                      </DropdownMenuItem>
                    )}
                    {/* Quem virou pessoal sai da operação e antes só voltava pela ficha: aqui é a mesma ação (DELETE .../personal), para gerente ou dono. */}
                    {c.is_personal && podeDesmarcarPessoal && (
                      <DropdownMenuItem
                        disabled={desmarcarPessoal.isPending}
                        aria-label={`${t("Desmarcar pessoal")} ${displayName(c)}`}
                        onSelect={() => desmarcarPessoal.mutate(c.id)}
                      >
                        <UserMinus size={16} weight="regular" aria-hidden />
                        {t("Desmarcar pessoal")}
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem
                      className="text-error-fg focus:text-error-fg"
                      aria-label={`${t("Excluir contato")} ${displayName(c)}`}
                      onSelect={() => setAlvo(c)}
                    >
                      <Trash size={16} weight="regular" aria-hidden />
                      {t("Excluir contato")}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>

    <AlertDialog open={alvo !== null} onOpenChange={(open) => { if (!open) setAlvo(null); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("Excluir contato?")}</AlertDialogTitle>
          <AlertDialogDescription>
            {alvo
              ? `${t("Isso remove")} ${displayName(alvo, t)} ${t("e a conversa associada, se houver. Esta ação não pode ser desfeita.")}`
              : null}
            {/*
              O aviso ANTES do clique (issue #1925): a recusa já nomeava o
              vínculo, mas só depois que a pessoa tentava. Mesma frase do 409
              (plural e chave vindos do servidor), e o link vai direto para a
              Agenda — é lá que o compromisso é cancelado.
            */}
            {avisoDeVinculo ? (
              <span className="mt-2 block text-sm font-medium text-warning-fg">
                {avisoDeVinculo}{" "}
                <Link href="/app/agenda" className="underline">
                  {t("Abrir Agenda")}
                </Link>
              </span>
            ) : null}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={del.isPending}>{t("Cancelar")}</AlertDialogCancel>
          <Button
            variant="destructive"
            onClick={() => void confirmarExclusao()}
            disabled={del.isPending}
          >
            {del.isPending ? t("Excluindo…") : t("Excluir")}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    {/* Issue #2715 — edição pela linha. Montado só com alvo escolhido, no
        mesmo molde do AlertDialog de exclusão: fechar zera o state. */}
    {contatoEmEdicao && (
      <EditContactDialog
        contact={contatoEmEdicao}
        open
        onOpenChange={(v) => { if (!v) setContatoEmEdicao(null); }}
      />
    )}
    {/* Issue #2382 — o seletor de canal, quando há mais de um elegível. */}
    {seletorDeCanal}
    </>
  );
}
