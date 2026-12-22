"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { ContadorDeCasos } from "@/components/shell/ContadorDeCasos";
import { VersionFooter } from "@/components/shell/VersionFooter";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useT } from "@/hooks/i18n/useT";
import type { Role } from "@/lib/auth/types";
import type { ModuloOpcional } from "@/lib/instalacao/modulos";
import type { InterfaceSettings } from "@/lib/navigation/interface";
import { central, type AbaVisivel } from "@/lib/navigation/registry";
import type { CapacidadeDaOrganizacao } from "@/lib/organizacao/capacidades";
import { CaretRight, MagnifyingGlass } from "@/lib/ui/icons";

interface Props {
  isPlatformAdmin: boolean;
  role: Role | null;
  interfaceSettings?: InterfaceSettings;
  modulosLigados: readonly ModuloOpcional[];
  capacidadesLigadas: readonly CapacidadeDaOrganizacao[];
}

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** A central de Configurações: abas, cartões e busca sobre o registro de navegação. */
export function CentralDeConfiguracoes(props: Props) {
  const t = useT();
  const params = useSearchParams();
  const busca = useRef<HTMLInputElement>(null);
  const [termo, setTermo] = useState("");

  const abas = central(
    props.isPlatformAdmin,
    props.role,
    props.interfaceSettings,
    props.modulosLigados,
    props.capacidadesLigadas,
  );
  // A aba ativa é estado LOCAL: trocar de aba não pode esperar o servidor. A página é
  // `force-dynamic` (consulta o banco a cada render), então um `router.replace` fazia o
  // clique parecer morto até a resposta chegar — sem esqueleto, sem sinal nenhum. A URL
  // acompanha por `history.replaceState` (o Next a sincroniza com `useSearchParams`).
  const abaDaUrl = params.get("aba");
  const [escolhida, setEscolhida] = useState(abaDaUrl);
  // Link de fora para outra aba (ex.: o menu) com a central já aberta: a URL manda.
  // Ajuste durante a renderização (padrão do React), não em efeito: sem render a mais.
  const [urlVista, setUrlVista] = useState(abaDaUrl);
  if (urlVista !== abaDaUrl) {
    setUrlVista(abaDaUrl);
    setEscolhida(abaDaUrl);
  }
  const aba = abas.find((a) => a.id === escolhida)?.id ?? abas[0]?.id ?? "";

  // "/" leva à busca, como na maioria dos apps — menos quando já se está digitando.
  useEffect(() => {
    const atalho = (e: KeyboardEvent) => {
      const alvo = e.target as HTMLElement;
      if (e.key !== "/" || alvo.closest("input, textarea, select, [contenteditable=true]")) return;
      e.preventDefault();
      busca.current?.focus();
    };
    window.addEventListener("keydown", atalho);
    return () => window.removeEventListener("keydown", atalho);
  }, []);

  const procurado = semAcento(termo.trim());
  const achados = procurado
    ? abas.flatMap((a) =>
        a.cartoes
          .map((c) => ({
            ...c,
            titulo: `${t(a.label)} · ${t(c.titulo)}`,
            itens: c.itens.filter((i) =>
              semAcento(`${t(a.label)} ${t(c.titulo)} ${t(i.label)} ${t(i.description)}`).includes(
                procurado,
              ),
            ),
          }))
          .filter((c) => c.itens.length > 0),
      )
    : [];

  return (
    <div className="mx-auto flex w-full max-w-[1350px] flex-col gap-6">
      <header className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div>
          <h1 className="es-page-title">{t("Configurações")}</h1>
          <p className="text-sm text-muted-foreground">
            {t("Gerencie sua conta, sua equipe e os recursos do CRM.")}
          </p>
        </div>
        <label className="flex h-11 w-full shrink-0 items-center gap-2 rounded-[10px] border bg-card px-3 text-muted-foreground focus-within:outline-2 focus-within:outline-(--ring) md:w-80">
          <MagnifyingGlass size={18} aria-hidden />
          <input
            ref={busca}
            type="search"
            value={termo}
            onChange={(e) => setTermo(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && setTermo("")}
            placeholder={t("Buscar configurações")}
            aria-label={t("Buscar configurações")}
            className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-hidden"
          />
          <kbd className="rounded-md border px-1.5 text-xs" aria-hidden>
            /
          </kbd>
        </label>
      </header>

      <Tabs
        value={procurado ? "" : aba}
        onValueChange={(v) => {
          setTermo("");
          setEscolhida(v);
          window.history.replaceState(null, "", `/app/settings?aba=${v}`);
        }}
      >
        <TabsList className="flex w-full gap-6">
          {abas.map((a) => {
            const Icone = a.icon;
            return (
              <TabsTrigger key={a.id} value={a.id} className="gap-2">
                <Icone size={18} aria-hidden className="max-lg:hidden" />
                {t(a.label)}
              </TabsTrigger>
            );
          })}
        </TabsList>
        {abas.map((a) => (
          <TabsContent key={a.id} value={a.id} className="mt-6">
            <Cartoes cartoes={a.cartoes} />
          </TabsContent>
        ))}
      </Tabs>

      {procurado &&
        (achados.length > 0 ? (
          <Cartoes cartoes={achados} />
        ) : (
          <div role="status" className="rounded-[14px] border bg-card p-8 text-center text-sm">
            <p>{t("Nenhuma configuração encontrada.")}</p>
            <button
              type="button"
              className="mt-2 min-h-11 font-semibold underline"
              onClick={() => {
                setTermo("");
                busca.current?.focus();
              }}
            >
              {t("Limpar busca")}
            </button>
          </div>
        ))}

      <VersionFooter collapsed={false} />
    </div>
  );
}

function Cartoes({ cartoes }: { cartoes: AbaVisivel["cartoes"] }) {
  const t = useT();
  return (
    <div className="grid grid-cols-1 items-start gap-5 min-[800px]:grid-cols-2 min-[1150px]:grid-cols-3">
      {cartoes.map((c) => {
        const Icone = c.icon;
        const id = `central-${semAcento(c.titulo).replace(/[^a-z0-9]+/g, "-")}`;
        return (
          <section key={c.titulo} aria-labelledby={id} className="rounded-[14px] border bg-card">
            <div className="flex items-center gap-3 border-b p-5">
              <span className="grid size-10 shrink-0 place-items-center rounded-[10px] bg-(--color-accent-soft) text-accent-text">
                <Icone size={20} aria-hidden />
              </span>
              {/* O título da busca já vem traduzido e composto ("Aba · Cartão"). */}
              <h2 id={id} className="font-display text-base font-semibold">
                {t(c.titulo)}
              </h2>
            </div>
            <ul className="divide-y">
              {c.itens.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className="group flex items-center justify-between gap-3 px-5 py-4 hover:bg-surface-elevated"
                  >
                    <span className="min-w-0">
                      <span className="flex items-center gap-2 text-sm font-semibold">
                        {t(item.label)}
                        {item.contador === "casos" && <ContadorDeCasos compacto={false} />}
                      </span>
                      <span className="mt-1 block text-[13px] text-muted-foreground">
                        {t(item.description)}
                      </span>
                    </span>
                    <CaretRight size={16} aria-hidden className="shrink-0 text-muted-foreground" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
