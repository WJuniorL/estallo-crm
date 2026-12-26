"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { CountryCode } from "libphonenumber-js/max";
import { polyfillCountryFlagEmojis } from "country-flag-emoji-polyfill";

import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useT } from "@/hooks/i18n/useT";
import { buscarPaises, lerDigitado, paisPorIso, separarTelefone } from "@/lib/telefone/internacional";
import { CaretDown } from "@/lib/ui/icons";
import { cn } from "@/lib/utils";

// Windows não desenha bandeira em emoji (mostra "BR"): a fonte Twemoji Country
// Flags, servida pelo próprio app, entra só para os caracteres de bandeira.
const FONTE_BANDEIRAS = "Twemoji Country Flags";
const estiloDaBandeira = {
  fontFamily: `"${FONTE_BANDEIRAS}", "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`,
};
let bandeirasCarregadas = false;

/**
 * Telefone com bandeira, DDI (com busca por país ou DDI) e máscara do país.
 * Brasil é o padrão; digitar "+DDI" troca o país. `onChange` recebe o número
 * em E.164 (+5577997000332), ou "" quando o campo fica vazio.
 */
export function TelefoneInternacional({
  id,
  value,
  onChange,
  disabled,
  paisPadrao,
  erroId,
}: {
  id: string;
  value: string | null | undefined;
  onChange: (e164: string) => void;
  disabled?: boolean;
  /** País da organização (ISO), usado enquanto o campo está vazio. Brasil se não reconhecido. */
  paisPadrao?: string | null;
  /** Id da mensagem de erro que a tela mostra embaixo: marca o campo como inválido. */
  erroId?: string;
}) {
  const t = useT();
  const padrao = (paisPadrao && paisPorIso(paisPadrao.toUpperCase())?.iso) || "BR";
  const inicial = useMemo(() => separarTelefone(value, padrao), [value, padrao]);
  const [pais, setPais] = useState<CountryCode>(inicial.pais);
  const [texto, setTexto] = useState(inicial.mostrado);
  const [ddiDesconhecido, setDdiDesconhecido] = useState(false);
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState("");
  const atual = paisPorIso(pais) ?? paisPorIso("BR")!;
  const lista = useMemo(() => buscarPaises(busca), [busca]);
  const campo = useRef<HTMLInputElement>(null);
  const ultimoEnviado = useRef<string | null | undefined>(value);

  useEffect(() => {
    if (!bandeirasCarregadas) {
      bandeirasCarregadas = true;
      // Sem canvas (ambiente de teste), fica a bandeira que o sistema souber desenhar.
      try {
        polyfillCountryFlagEmojis(FONTE_BANDEIRAS, "/fonts/TwemojiCountryFlags.woff2");
      } catch {
        /* sem polyfill */
      }
    }
  }, []);

  // Valor trocado de fora (o formulário reabriu com outro contato): o campo acompanha.
  useEffect(() => {
    if (value === ultimoEnviado.current) return;
    ultimoEnviado.current = value;
    const s = separarTelefone(value, padrao);
    setPais(s.pais);
    setTexto(s.mostrado);
    setDdiDesconhecido(false);
  }, [value]);

  function aplicar(raw: string, p: CountryCode) {
    const r = lerDigitado(raw, p);
    setPais(r.pais);
    setTexto(r.mostrado);
    setDdiDesconhecido(r.ddiDesconhecido);
    ultimoEnviado.current = r.valor;
    onChange(r.valor);
  }

  function escolher(iso: CountryCode) {
    setAberto(false);
    setBusca("");
    // DDI desconhecido digitado ("+999 …"): tira só o "+", os dígitos ficam.
    aplicar(texto.replace(/^\s*\+/, ""), iso);
    requestAnimationFrame(() => campo.current?.focus());
  }

  const avisoId = `${id}-aviso`;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex gap-2">
        <Popover
          open={aberto}
          onOpenChange={(o) => {
            setAberto(o);
            if (!o) setBusca("");
          }}
        >
          <PopoverTrigger
            type="button"
            disabled={disabled}
            aria-label={`${t("País e DDI")}: ${atual.nome} (+${atual.ddi})`}
            data-testid={`${id}-pais`}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md border border-input bg-transparent px-3 text-sm tabular-nums hover:bg-muted disabled:opacity-50"
          >
            <span aria-hidden className="text-lg leading-none" style={estiloDaBandeira}>
              {atual.bandeira}
            </span>
            <span>+{atual.ddi}</span>
            <CaretDown size={12} className="text-muted-foreground" aria-hidden />
          </PopoverTrigger>
          <PopoverContent align="start" className="flex w-[min(320px,calc(100vw-32px))] flex-col p-0">
            <div className="border-b p-2">
              <Input
                autoFocus
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder={t("Buscar por país ou DDI")}
                aria-label={t("Buscar por país ou DDI")}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (lista[0]) escolher(lista[0].iso);
                  }
                }}
              />
            </div>
            <div role="listbox" aria-label={t("Países")} className="max-h-[min(300px,50vh)] overflow-y-auto py-1">
              {lista.length === 0 && (
                <p className="px-3 py-4 text-center text-sm text-muted-foreground">{t("Nenhum país encontrado.")}</p>
              )}
              {lista.map((p) => (
                <button
                  key={p.iso}
                  type="button"
                  role="option"
                  aria-selected={p.iso === pais}
                  onClick={() => escolher(p.iso)}
                  className={cn(
                    "flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm outline-hidden hover:bg-muted focus-visible:bg-muted",
                    p.iso === pais && "font-semibold",
                  )}
                >
                  <span aria-hidden className="text-lg leading-none" style={estiloDaBandeira}>
                    {p.bandeira}
                  </span>
                  <span className="flex-1">{p.nome}</span>
                  <span className="tabular-nums text-muted-foreground">+{p.ddi}</span>
                </button>
              ))}
            </div>
          </PopoverContent>
        </Popover>
        <Input
          ref={campo}
          id={id}
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          value={texto}
          disabled={disabled}
          placeholder={pais === "BR" ? "(00) 00000-0000" : t("Número com código de área")}
          aria-invalid={ddiDesconhecido || !!erroId || undefined}
          aria-describedby={ddiDesconhecido ? avisoId : erroId}
          className="tabular-nums"
          onChange={(e) => {
            let raw = e.target.value;
            // O cursor vai para o fim a cada tecla; apagar sobre "(", ")" ou "-" apaga o último dígito.
            const antes = texto.replace(/\D/g, "");
            if (
              (e.nativeEvent as InputEvent).inputType === "deleteContentBackward" &&
              !raw.trim().startsWith("+") &&
              raw.replace(/\D/g, "") === antes
            )
              raw = antes.slice(0, -1);
            aplicar(raw, pais);
          }}
        />
      </div>
      {ddiDesconhecido && (
        <span id={avisoId} className="text-xs text-error-fg">
          {t("Código de país não reconhecido. Corrija o DDI depois do + ou escolha o país na lista.")}
        </span>
      )}
    </div>
  );
}
