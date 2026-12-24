/**
 * A RÉGUA DA COBRANÇA, PURA (spec da cobrança do revendedor §3.2, D-5, D-6).
 *
 * Diz o que fazer com UMA assinatura agora: nada, reativar, suspender, avisar
 * ou cancelar no provedor. Sem banco e sem relógio: `agora` é injetado, e quem
 * age é `aplicarRegua` (`lib/cobranca/sincronizar.ts`), só por funções SQL
 * idempotentes. As garantias, cada uma com caso em `regua.test.ts`:
 *   - o prazo de operação termina cinco dias corridos após o vencimento;
 *   - os avisos orientam a renovação durante a tolerância;
 *   - teste grátis vencido sem pagamento vira dívida (não é acesso eterno);
 *   - suspensão administrativa é do dono: a régua não avisa nem reativa.
 */
import type { AvisoDaRegua, EstadoDaAssinatura } from "@/lib/cobranca/vocabulario";
import { ehOperante, tipoDaSuspensao } from "@/lib/organizacao/operante";

import { acessoDaAssinatura } from "./acesso-da-assinatura";

const HORA_MS = 3_600_000;
const DIA_MS = 24 * HORA_MS;
const JANELA_DO_AVISO_FINAL_MS = 2 * DIA_MS;
const ANTECEDENCIA_DO_FIM_DO_TESTE_MS = 3 * DIA_MS;
/** Suspensa e ainda devendo: um lembrete por semana, com o caminho para pagar no e-mail. */
const LEMBRETE_DA_SUSPENSAO_MS = 7 * DIA_MS;
/** Depois destes, silêncio (24/12/2026, decisão do dono): insistir vira spam e derruba a entrega dos outros e-mails. */
const MAX_LEMBRETES_DA_SUSPENSAO = 4;

export interface AssinaturaNaRegua {
  readonly estado: EstadoDaAssinatura;
  readonly temProvedor: boolean;
  readonly cancelaNoFim: boolean;
  readonly assinaturasVivas: number;
  readonly trialAte: Date | null;
  readonly vencidaDesde: Date | null;
  readonly proximoVencimento: Date | null;
  readonly ultimoAviso: AvisoDaRegua | null;
  readonly ultimoAvisoEm: Date | null;
}

export interface OrgNaRegua {
  readonly status: string;
  readonly suspendedKind: string | null;
  readonly suspendedAt: Date | null;
}

/** De onde vem a dívida — muda a frase do aviso, nunca a régua. */
export type OrigemDaDivida = "atraso" | "teste" | "cancelamento";

export type AcaoDaRegua =
  | { tipo: "nada" }
  | { tipo: "reativar" }
  | { tipo: "suspender"; debitoDesde: Date }
  | { tipo: "avisar"; aviso: AvisoDaRegua; debitoDesde: Date | null; data: Date; origem: OrigemDaDivida }
  | { tipo: "cancelar_no_provedor" };

export interface DecisaoDaRegua {
  readonly acao: AcaoDaRegua;
  /** O estado depois da transição de tempo (teste vencido sem provedor vira `em_atraso`). */
  readonly estado: EstadoDaAssinatura;
  /** `vencida_desde` a gravar antes da ação; `null` = não mexe. */
  readonly gravarVencidaDesde: Date | null;
}

const NADA: AcaoDaRegua = { tipo: "nada" };

export function decidirRegua(
  a: AssinaturaNaRegua,
  org: OrgNaRegua,
  agora: Date,
): DecisaoDaRegua {
  const t = agora.getTime();
  let estado = a.estado;
  let vencida = a.vencidaDesde;
  let gravar: Date | null = null;
  const decisao = (acao: AcaoDaRegua): DecisaoDaRegua => ({ acao, estado, gravarVencidaDesde: gravar });

  const suspensao = tipoDaSuspensao(org.status, org.suspendedKind);
  if (suspensao === "administrativa") return decisao(NADA);
  if (suspensao === null && !ehOperante(org.status)) {
    // Redigida ou arquivada: ninguém vai pagar nem usar. Cancela uma vez no provedor, sem aviso.
    const cobraAinda = a.temProvedor && a.estado !== "cancelada" && !a.cancelaNoFim;
    return decisao(cobraAinda ? { tipo: "cancelar_no_provedor" } : NADA);
  }

  // O vencimento gravado vale também quando a última leitura do provedor
  // ainda dizia que a empresa estava no teste.
  if (estado === "trial" && (a.trialAte ? a.trialAte.getTime() <= t : !a.temProvedor)) {
    estado = "em_atraso";
    vencida = a.trialAte ?? agora;
    gravar = vencida;
  }

  // Plano lançado à mão (pago fora do provedor): ninguém relê, então quem faz o
  // vencimento valer é a data gravada. Sem data, a concessão não vence.
  if (estado === "ativa" && !a.temProvedor && a.proximoVencimento && a.proximoVencimento.getTime() <= t) {
    estado = "em_atraso";
    vencida = a.proximoVencimento;
    gravar = vencida;
  }

  const suspensaPorCobranca = suspensao === "cobranca";
  if ((estado === "ativa" || estado === "trial") && suspensaPorCobranca) return decisao({ tipo: "reativar" });

  let debito: Date | null = null;
  if (estado === "em_atraso" || (estado === "cancelada" && a.proximoVencimento === null)) {
    // Sem data persistida, `agora` mudaria a cada rodada e nenhum aviso
    // "pertenceria" à dívida: a primeira avaliação grava o início dela.
    if (vencida === null) {
      vencida = agora;
      gravar = agora;
    }
    debito = vencida;
  } else if (estado === "cancelada" && a.proximoVencimento !== null && a.proximoVencimento.getTime() <= t) {
    debito = a.proximoVencimento;
  }

  if (debito !== null) {
    const origem: OrigemDaDivida = estado === "cancelada" ? "cancelamento" : a.temProvedor || a.proximoVencimento ? "atraso" : "teste";
    if (suspensaPorCobranca) {
      // Um e-mail de "suspensa" e silêncio para sempre não recupera receita: um
      // lembrete por semana. `debitoDesde` = agora − 7 d faz a função SQL aceitar
      // o MESMO aviso de novo só quando o anterior é mais velho que isso.
      const ultimo = a.ultimoAvisoEm?.getTime() ?? 0;
      // Sem contador no banco: as semanas entre a suspensão e o último aviso dizem
      // quantos lembretes já saíram, porque o intervalo entre dois passa sempre de 7 d.
      // Sem a data da suspensão não dá para contar, e aí não se insiste.
      const jaLembrou = org.suspendedAt
        ? Math.floor((ultimo - org.suspendedAt.getTime()) / LEMBRETE_DA_SUSPENSAO_MS)
        : MAX_LEMBRETES_DA_SUSPENSAO;
      return decisao(
        t - ultimo > LEMBRETE_DA_SUSPENSAO_MS && jaLembrou < MAX_LEMBRETES_DA_SUSPENSAO
          ? { tipo: "avisar", aviso: "suspensa", debitoDesde: new Date(t - LEMBRETE_DA_SUSPENSAO_MS), data: debito, origem }
          : NADA,
      );
    }
    const acesso = acessoDaAssinatura({
      estado,
      trialAte: a.trialAte,
      vencidaDesde: debito,
      proximoVencimento: a.proximoVencimento,
    }, agora);
    if (acesso.tipo === "liberado") return decisao(NADA);
    if (acesso.tipo === "somente_leitura") return decisao({ tipo: "suspender", debitoDesde: debito });
    // Um aviso só "pertence" a esta dívida se foi dado depois que ela começou:
    // quem pagou e voltou a dever recebe o aviso final de novo.
    const avisoDaDivida =
      a.ultimoAvisoEm !== null && a.ultimoAvisoEm.getTime() >= debito.getTime()
        ? { aviso: a.ultimoAviso, em: a.ultimoAvisoEm.getTime() }
        : null;
    const avisoFinalDado = avisoDaDivida?.aviso === "suspende_em_breve" || avisoDaDivida?.aviso === "suspensa";
    if (t >= acesso.bloqueiaEm.getTime() - JANELA_DO_AVISO_FINAL_MS && !avisoFinalDado) {
      return decisao({ tipo: "avisar", aviso: "suspende_em_breve", debitoDesde: debito, data: acesso.bloqueiaEm, origem });
    }
    if (avisoDaDivida === null) {
      return decisao({ tipo: "avisar", aviso: "venceu", debitoDesde: debito, data: debito, origem });
    }
    return decisao(NADA);
  }

  const fimDoTeste = a.trialAte?.getTime() ?? null;
  if (
    estado === "trial" &&
    a.assinaturasVivas === 0 &&
    a.ultimoAviso === null &&
    fimDoTeste !== null &&
    fimDoTeste > t &&
    fimDoTeste - ANTECEDENCIA_DO_FIM_DO_TESTE_MS <= t
  ) {
    return decisao({ tipo: "avisar", aviso: "trial_acabando", debitoDesde: null, data: new Date(fimDoTeste), origem: "teste" });
  }
  return decisao(NADA);
}
