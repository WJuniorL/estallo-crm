import type { DefinicaoDeCampo } from "@/lib/campos/definicao";
import type { ModoDeEtiqueta } from "@/lib/inbox/marcador-da-conversa";

/** Os filtros da tela de Contatos, num objeto só — é o que o painel "Filtros" edita. */
export interface FiltrosDeContatos {
  tags: string[];
  tagMode: ModoDeEtiqueta | undefined;
  origens: string[];
  /** Dias desde o último ganho: "de X dias até Y dias". Texto, porque é o que o campo guarda. */
  ganhoDe: string;
  ganhoAte: string;
  /** Campo personalizado → valor escolhido/digitado. Vazio = sem filtro naquele campo. */
  campos: Record<string, string>;
  soPessoais: boolean;
}

export const SEM_FILTROS: FiltrosDeContatos = {
  tags: [],
  tagMode: undefined,
  origens: [],
  ganhoDe: "",
  ganhoAte: "",
  campos: {},
  soPessoais: false,
};

/** Como cada tipo de campo é comparado. Tipos fora daqui (número, moeda, data) não entram no filtro. */
export function modoDoCampo(tipo: DefinicaoDeCampo["type"]): "eq" | "contem" | null {
  switch (tipo) {
    case "select":
    case "boolean":
      return "eq";
    case "text":
    case "textarea":
    case "email":
    case "phone":
    case "url":
    case "multiselect":
      return "contem";
    default:
      return null;
  }
}

export function inteiroOuNada(texto: string): number | undefined {
  const n = Number.parseInt(texto, 10);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

/** `chave:modo:valor`, o formato que a API lê. Só campos que existem e têm valor. */
export function paramDeCampos(
  campos: Record<string, string>,
  defs: readonly DefinicaoDeCampo[],
): string[] {
  const saida: string[] = [];
  for (const d of defs) {
    const valor = (campos[d.key] ?? "").trim();
    const modo = modoDoCampo(d.type);
    if (valor && modo) saida.push(`${d.key}:${modo}:${valor}`);
  }
  return saida;
}

export function quantosFiltros(f: FiltrosDeContatos): number {
  return (
    (f.tags.length > 0 ? 1 : 0) +
    (f.origens.length > 0 ? 1 : 0) +
    (inteiroOuNada(f.ganhoDe) !== undefined || inteiroOuNada(f.ganhoAte) !== undefined ? 1 : 0) +
    Object.values(f.campos).filter((v) => v.trim() !== "").length +
    (f.soPessoais ? 1 : 0)
  );
}
