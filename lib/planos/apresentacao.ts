import type { Intervalo } from "@/lib/cobranca/vocabulario";

/** Dados públicos usados na vitrine da empresa. */
export const DESCONTO_DO_INTERVALO: Record<Intervalo, number> = { mes: 0, semestre: 17, ano: 28 };

export const APRESENTACAO_DOS_NIVEIS = {
  Essencial: { nome: "Essencial", descricao: "Para começar a organizar o comercial.", destaque: false },
  Profissional: { nome: "Profissional", descricao: "Para equipes em crescimento que precisam integrar ferramentas.", destaque: true },
  Escala: { nome: "Escala", descricao: "Para operações que escalam com volume.", destaque: false },
} as const;
