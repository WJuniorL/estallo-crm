"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { LogotipoDoProduto, SimboloDoProduto } from "@/components/branding/MarcaDoProduto";
import { ConnectionHealthDot } from "@/components/connections/ConnectionHealthDot";
import { ContadorDaFila } from "@/components/shell/ContadorDaFila";
import { ContadorDeTarefas } from "@/components/shell/ContadorDeTarefas";
import { useAuth } from "@/hooks/auth/AuthProvider";
import { useT } from "@/hooks/i18n/useT";
import { useFunisFixados } from "@/hooks/kanban/useFunisFixados";
import { marcaEhADoProduto } from "@/lib/branding";
import { useMarcaDaInstalacao } from "@/lib/branding/contexto";
import { CENTRAL_HREF, central, sidebarGroups } from "@/lib/navigation/registry";
import { Gear, PushPin } from "@/lib/ui/icons";
import { cn } from "@/lib/utils";

/** Ordem do protótipo do dono; o que entrar no menu e não estiver aqui vai para o fim. */
const ORDEM = [
  "/app/inbox",
  "/app/contacts",
  "/app/kanban",
  "/app/tasks",
  "/app/automations",
  "/app/ai/agents",
  "/app/connections",
  "/app/campaigns",
];
/** Fecha a lista, abaixo de Configurações. */
const ULTIMO = "/app/dashboard";

const posicao = (href: string) => {
  const i = ORDEM.indexOf(href);
  return i < 0 ? ORDEM.length : i;
};

/**
 * O menu principal: itens soltos, na mesma ordem no trilho do computador e na
 * gaveta do celular. O que não está aqui mora na central de Configurações.
 *
 * Não decide quem vê o quê: isso é de `lib/navigation/registry.ts`.
 */
export function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  // A barra lateral aparece em TODA tela — traduzi-la aqui é o que faz a
  // escolha de idioma virar algo visível no primeiro clique.
  const t = useT();
  const pathname = usePathname();
  const { user, activeOrg } = useAuth();
  const { fixados } = useFunisFixados();
  const quem = [
    user.is_platform_admin && !user.support,
    activeOrg?.role ?? null,
    activeOrg?.interface_settings,
    activeOrg?.modulos_ligados ?? [],
    activeOrg?.capacidades_ligadas ?? [],
  ] as const;
  const itens = sidebarGroups(...quem)
    .flatMap((g) => g.items)
    .sort((a, b) => posicao(a.href) - posicao(b.href));
  const naCentral = central(...quem).flatMap((a) => a.cartoes.flatMap((c) => c.itens));

  const ativo = (href: string) => pathname === href || pathname.startsWith(href + "/");
  // Tela que só se alcança pela central acende "Configurações": é por onde se volta.
  const configuracoesAtiva =
    !itens.some((i) => ativo(i.href)) &&
    !fixados.some((f) => ativo(`/app/pipelines/${f.id}`)) &&
    (ativo(CENTRAL_HREF) || naCentral.some((i) => ativo(i.href)));

  const brand = useMarcaDaInstalacao();
  // A organização aparece na barra superior; a marca vem do layout da plataforma.
  const nome = brand.name;
  const logo = brand.logoUrl;
  const logoEscuro =
    activeOrg?.marca?.logoDarkUrl !== undefined
      ? activeOrg.marca.logoDarkUrl
      : activeOrg?.marca?.logoUrl
        ? null
        : brand.logoDarkUrl;
  // Só quando NINGUÉM — nem a instalação, nem a organização — pôs marca própria:
  // é a condição de `lib/branding.ts`, avaliada sobre o que a barra vai mostrar.
  const marcaDoProduto = marcaEhADoProduto({ name: nome, logoUrl: logo ?? null });

  const desenhar = (item: (typeof itens)[number]) => {
    const Icon = item.icon;
    return (
      <ItemDoMenu
        key={item.href}
        href={item.href}
        rotulo={t(item.label)}
        ativo={ativo(item.href)}
        onNavigate={onNavigate}
        icone={<Icon size={22} weight={ativo(item.href) ? "fill" : "regular"} aria-hidden />}
        canto={
          item.healthDot ? (
            <ConnectionHealthDot />
          ) : item.contador === "fila" ? (
            <ContadorDaFila compacto={false} />
          ) : item.contador === "tarefas" ? (
            <ContadorDeTarefas compacto={false} />
          ) : null
        }
      />
    );
  };

  return (
    <>
      {/* Duas versões da marca, e o CSS mostra uma: símbolo no trilho fechado,
          logotipo aberto (e sempre na gaveta). */}
      <div className="flex h-14 shrink-0 items-center overflow-hidden border-b px-4">
        <span className="menu-so-fechado w-10 justify-center">
          {marcaDoProduto ? (
            <SimboloDoProduto nome={nome} className="h-[max(2rem,3.3dvh)] w-[max(2rem,3.3dvh)]" />
          ) : (
            // Spread e não `[0]`: nome começando com emoji ou acento composto
            // quebraria no meio do code point.
            <span aria-label={nome} className="text-lg font-bold">
              {[...nome][0]?.toUpperCase() ?? brand.initial}
            </span>
          )}
        </span>
        <span className="menu-so-aberto min-w-0 items-center">
          {logo || logoEscuro ? (
            // Sem arte própria para o escuro, preserva a proteção de contraste.
            <span
              className={cn(
                "block min-w-0 rounded-md",
                !logoEscuro && "dark:bg-white dark:px-2 dark:py-1 dark:shadow-sm",
              )}
            >
              {/* <img> em vez de next/image de propósito: a URL vem de quem hospeda,
                  e next/image exige allowlist de domínios fechada em build. Altura
                  fixa e largura livre porque a arte tem proporção desconhecida. */}
              {logo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={logo}
                  alt={nome}
                  className={cn(
                    "h-7 w-auto max-w-[min(10rem,100%)] object-contain",
                    logoEscuro && "dark:hidden",
                  )}
                />
              ) : (
                <span className="block min-w-0 truncate dark:hidden" title={nome}>
                  {nome}
                </span>
              )}
              {logoEscuro ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={logoEscuro}
                  alt={nome}
                  className="hidden h-7 w-auto max-w-[min(10rem,100%)] object-contain dark:block"
                />
              ) : null}
            </span>
          ) : marcaDoProduto ? (
            <LogotipoDoProduto nome={nome} className="h-8 w-auto" />
          ) : (
            <span className="min-w-0 truncate font-semibold tracking-tight" title={nome}>
              {nome}
            </span>
          )}
        </span>
      </div>
      {/* As linhas dividem a altura; em tela baixa, o menu rola. */}
      <nav
        className="flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto px-2.5 py-1.5"
        aria-label={t("Navegação principal")}
      >
        <ul className="flex flex-1 flex-col">
          {itens
            .filter((i) => i.href !== ULTIMO)
            .map((item) =>
              item.href === "/app/kanban"
                ? // Funis fixados (até 3) entram ACIMA de "Funis" (pedido do dono).
                  [
                    ...fixados.map((f, i) => (
                      <ItemDoMenu
                        key={f.id}
                        href={`/app/pipelines/${f.id}`}
                        rotulo={f.nome}
                        titulo={`${t("Funis fixados")}: ${f.nome}`}
                        ativo={ativo(`/app/pipelines/${f.id}`)}
                        onNavigate={onNavigate}
                        numero={fixados.length > 1 ? i + 1 : undefined}
                        icone={<PushPin size={22} weight="fill" aria-hidden />}
                        testId={`funil-fixado-${f.id}`}
                      />
                    )),
                    desenhar(item),
                  ]
                : desenhar(item),
            )}
          {naCentral.length > 0 && (
            <>
              <li aria-hidden className="mx-1.5 h-px shrink-0 bg-white/15" />
              <ItemDoMenu
                href={CENTRAL_HREF}
                rotulo={t("Configurações")}
                ativo={configuracoesAtiva}
                onNavigate={onNavigate}
                icone={
                  <Gear size={22} weight={configuracoesAtiva ? "fill" : "regular"} aria-hidden />
                }
              />
            </>
          )}
          {itens.filter((i) => i.href === ULTIMO).map(desenhar)}
        </ul>
      </nav>
    </>
  );
}

/** Um item do menu — classes `.nav-item*` e `.menu-trilho*` em `app/globals.css`. */
function ItemDoMenu({
  href,
  rotulo,
  titulo,
  ativo,
  onNavigate,
  icone,
  numero,
  testId,
  canto,
}: {
  href: string;
  rotulo: string;
  /** Texto do `title` quando difere do rótulo (o nome completo do funil fixado). */
  titulo?: string;
  ativo: boolean;
  onNavigate?: () => void;
  icone: ReactNode;
  /** O "1", "2", "3" dos funis fixados, visível no trilho fechado. */
  numero?: number;
  testId?: string;
  /** Contador ou ponto de saúde: canto do ícone fechado, fim da linha aberto. */
  canto?: ReactNode;
}) {
  return (
    <li className="flex min-h-11 flex-1 items-center">
      <Link
        href={href}
        title={titulo}
        aria-current={ativo ? "page" : undefined}
        onClick={onNavigate}
        data-testid={testId}
        className="nav-item"
      >
        {icone}
        {numero !== undefined && (
          <span className="menu-so-fechado nav-item-numero" aria-hidden>
            {numero}
          </span>
        )}
        <span className="menu-rotulo min-w-0 flex-1 truncate">{rotulo}</span>
        {canto && <span className="menu-canto flex">{canto}</span>}
      </Link>
    </li>
  );
}

/**
 * O trilho do computador: ocupa 72px na linha e, aberto, passa POR CIMA do
 * conteúdo — nada da tela se desloca.
 *
 * ⚠️ `sticky`, e nunca `fixed`: com `fixed` a barra sai do fluxo e o conteúdo
 * precisa de uma segunda medida para se afastar dela. `h-dvh` e não `h-screen`
 * porque no tablet a barra de endereço aparece e some.
 */
export function Sidebar() {
  return (
    <aside className="menu-trilho sticky top-[var(--faixas-topo,0px)] z-40 h-dvh max-h-[calc(100dvh-var(--faixas-topo,0px))] w-[72px] shrink-0">
      <div className="menu-trilho-painel estallo-navigation flex flex-col border-r">
        <SidebarContent />
      </div>
    </aside>
  );
}
