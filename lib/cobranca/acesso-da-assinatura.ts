import type { EstadoDaAssinatura } from "./vocabulario";

export const DIAS_DE_TOLERANCIA_DO_PLANO = 5;
const DIA_EM_MS = 86_400_000;

type Instante = Date | string | null;

export interface AssinaturaParaAcesso {
  estado: EstadoDaAssinatura;
  trialAte: Instante;
  vencidaDesde: Instante;
  proximoVencimento: Instante;
}

export interface LinhaDaAssinaturaParaAcesso {
  estado: EstadoDaAssinatura;
  trial_ate: string | null;
  vencida_desde: string | null;
  proximo_vencimento: string | null;
}

export type AcessoDaAssinatura =
  | { tipo: "liberado" }
  | { tipo: "tolerancia" | "somente_leitura"; venceuEm: Date; bloqueiaEm: Date };

function dataValida(valor: Instante): Date | null {
  if (valor === null) return null;
  const data = new Date(valor);
  return Number.isFinite(data.getTime()) ? data : null;
}

/** A ausência de assinatura representa uma organização isenta. */
export function acessoDaAssinatura(
  assinatura: AssinaturaParaAcesso | null,
  agora: Date,
): AcessoDaAssinatura {
  if (!assinatura || assinatura.estado === "ativa") return { tipo: "liberado" };

  const venceuEm =
    assinatura.estado === "trial"
      ? dataValida(assinatura.trialAte)
      : assinatura.estado === "cancelada"
        ? dataValida(assinatura.proximoVencimento) ?? dataValida(assinatura.vencidaDesde)
        : dataValida(assinatura.vencidaDesde);
  if (!venceuEm || venceuEm > agora) return { tipo: "liberado" };

  const bloqueiaEm = new Date(venceuEm.getTime() + DIAS_DE_TOLERANCIA_DO_PLANO * DIA_EM_MS);
  return {
    tipo: agora >= bloqueiaEm ? "somente_leitura" : "tolerancia",
    venceuEm,
    bloqueiaEm,
  };
}

export function acessoDaLinhaDaAssinatura(linha: LinhaDaAssinaturaParaAcesso | null | undefined, agora: Date) {
  return acessoDaAssinatura(linha ? {
    estado: linha.estado,
    trialAte: linha.trial_ate,
    vencidaDesde: linha.vencida_desde,
    proximoVencimento: linha.proximo_vencimento,
  } : null, agora);
}
