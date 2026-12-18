/**
 * A permissão efetiva de uma pessoa: ajuste individual → departamento → padrão de hoje, campo a campo, com o papel
 * como teto. Função pura. Spec: docs/specs/23-spec-departamentos-e-permissoes.md.
 *
 * `fn_permissao_calcular` (migration 0751) é o espelho EXATO em SQL, e é ela que as policies usam. Mudou aqui, muda
 * lá: `tests/invariants/permissoes-departamentos.test.ts` (paridade) roda os mesmos casos nas duas.
 */
import { ROLE_RANK, type Role } from "@/lib/auth/types";

export const RECURSOS = [
  "conversas",
  "negocios",
  "contatos",
  "agentes",
  "automacoes",
  "relatorios",
  "configuracoes",
] as const;
export type Recurso = (typeof RECURSOS)[number];

/** O que a tela oferece. */
export const NIVEIS = ["nenhum", "meus", "departamento", "todos"] as const;
export type Nivel = (typeof NIVEIS)[number];
/** `somente_meus` é o `visibility_mode = own` herdado; não se escolhe. */
export type NivelEfetivo = Nivel | "somente_meus";

/** Recursos cujos itens têm responsável. Nos demais, "meus" não significa nada. */
export const COM_RESPONSAVEL: readonly Recurso[] = ["conversas", "negocios", "contatos", "relatorios"];

export type Acao = "excluir" | "exportar";

/** O menor papel que faz a ação hoje. Ausente = a ação não existe nesse módulo, e a tela não a oferece. */
export const PISO_DA_ACAO: Record<Recurso, Partial<Record<Acao, Role>>> = {
  conversas: { excluir: "manager", exportar: "agent" },
  negocios: { excluir: "agent" },
  contatos: { excluir: "agent", exportar: "agent" },
  agentes: {},
  automacoes: { excluir: "manager", exportar: "manager" },
  relatorios: {},
  configuracoes: {},
};

/** O que fica salvo no departamento e no ajuste. Chave ausente herda; lista vazia = todos. */
export interface Permissoes {
  recursos?: Partial<Record<Recurso, { visibilidade?: Nivel; excluir?: boolean; exportar?: boolean }>>;
  canais?: string[];
  funis?: string[];
}

export interface PermissaoEfetiva {
  /** Há departamento ou ajuste valendo. `false` = regra de antes, sem recorte. */
  recorte: boolean;
  recursos: Record<Recurso, { visibilidade: NivelEfetivo; excluir: boolean; exportar: boolean }>;
  canais: string[];
  funis: string[];
}

export interface EntradaDaPermissao {
  papel: Role;
  /** `null` = sem departamento. */
  departamento: Permissoes | null;
  ajuste: Permissoes | null;
  /** `organizations.settings.visibility_mode`. */
  modo?: string | null;
}

function nivelPadrao(papel: Role, recurso: Recurso, modo: string | null | undefined): NivelEfetivo {
  if (papel !== "agent" || (recurso !== "conversas" && recurso !== "negocios")) return "todos";
  const m = modo ?? "own_and_unassigned";
  return m === "all" ? "todos" : m === "own_and_unassigned" ? "meus" : "somente_meus";
}

export function calcularPermissao({ papel, departamento, ajuste, modo }: EntradaDaPermissao): PermissaoEfetiva {
  const admin = papel === "admin";
  const recursos = {} as PermissaoEfetiva["recursos"];
  for (const r of RECURSOS) {
    const a = ajuste?.recursos?.[r];
    const d = departamento?.recursos?.[r];
    const pode = (acao: Acao) => {
      const piso = PISO_DA_ACAO[r][acao];
      return piso !== undefined && ROLE_RANK[papel] >= ROLE_RANK[piso] && (admin || (a?.[acao] ?? d?.[acao] ?? true));
    };
    recursos[r] = {
      visibilidade: admin ? "todos" : (a?.visibilidade ?? d?.visibilidade ?? nivelPadrao(papel, r, modo)),
      excluir: pode("excluir"),
      exportar: pode("exportar"),
    };
  }
  return {
    recorte: !admin && (departamento !== null || ajuste !== null),
    recursos,
    canais: admin ? [] : (ajuste?.canais ?? departamento?.canais ?? []),
    funis: admin ? [] : (ajuste?.funis ?? departamento?.funis ?? []),
  };
}

/** Lista vazia = todos. */
export function naLista(lista: readonly string[], id: string): boolean {
  return lista.length === 0 || lista.includes(id);
}

export type Origem = "ajuste" | "departamento" | "padrao";

/** De onde vem cada campo, para a tela mostrar "Do departamento" ou "Ajustado". */
export function origemDosCampos(departamento: Permissoes | null, ajuste: Permissoes | null) {
  const de = (a: unknown, d: unknown): Origem => (a !== undefined ? "ajuste" : d !== undefined ? "departamento" : "padrao");
  const recursos = {} as Record<Recurso, { visibilidade: Origem; excluir: Origem; exportar: Origem }>;
  for (const r of RECURSOS) {
    const a = ajuste?.recursos?.[r];
    const d = departamento?.recursos?.[r];
    recursos[r] = {
      visibilidade: de(a?.visibilidade, d?.visibilidade),
      excluir: de(a?.excluir, d?.excluir),
      exportar: de(a?.exportar, d?.exportar),
    };
  }
  return { recursos, canais: de(ajuste?.canais, departamento?.canais), funis: de(ajuste?.funis, departamento?.funis) };
}
