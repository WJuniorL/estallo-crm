/**
 * "Testar regra": o que a automação FARIA para um lead/contato real — sem enviar
 * nada, sem gravar nada, sem esperar. Pura: recebe o contexto já hidratado.
 */
import { evaluateConditions, type ConditionLogic, type RuleCondition } from "@/lib/automation/conditions";

export interface AcaoParaSimular {
  type: string;
  config?: Record<string, unknown>;
  only_if?: { conditions: RuleCondition[]; logic?: ConditionLogic };
}

export type ResultadoDoPasso =
  /** Rodaria agora. */
  | "rodaria"
  /** O "Só se" é falso para este caso: seria dispensada. */
  | "dispensada"
  /** O "Só se" depende do que o cliente responder durante a espera — não dá para saber agora. */
  | "depende"
  /** A automação pararia aqui e voltaria depois. */
  | "espera"
  /** A automação termina aqui. */
  | "fim";

export interface PassoSimulado {
  posicao: number;
  type: string;
  resultado: ResultadoDoPasso;
  /** Quanto espera, quando `resultado === "espera"` (minutos) ou até que hora. */
  espera?: { minutos?: number; ate_as?: string; resposta?: boolean };
}

export interface Simulacao {
  /** As condições da regra batem com este caso? Se não, a regra nem começaria. */
  casa: boolean;
  passos: PassoSimulado[];
}

const dependeDoPasso = (c: RuleCondition) => c.field.startsWith("state.");

export function simularRegra(input: {
  conditions: RuleCondition[];
  condition_logic?: ConditionLogic;
  actions: AcaoParaSimular[];
  context: Record<string, unknown>;
}): Simulacao {
  const casa = evaluateConditions(input.conditions, input.context, input.condition_logic ?? "and");
  if (!casa) return { casa: false, passos: [] };

  const passos: PassoSimulado[] = [];
  for (const [posicao, a] of input.actions.entries()) {
    const soSe = a.only_if?.conditions ?? [];
    if (soSe.length) {
      if (soSe.some(dependeDoPasso)) {
        passos.push({ posicao, type: a.type, resultado: "depende" });
        continue;
      }
      if (!evaluateConditions(soSe, input.context, a.only_if?.logic ?? "and")) {
        passos.push({ posicao, type: a.type, resultado: "dispensada" });
        continue;
      }
    }
    if (a.type === "wait") {
      const c = (a.config ?? {}) as { minutes?: number; until_time?: string };
      passos.push({ posicao, type: a.type, resultado: "espera", espera: { minutos: c.minutes, ate_as: c.until_time } });
    } else if (a.type === "wait_for_reply") {
      const c = (a.config ?? {}) as { timeout_minutes?: number };
      passos.push({ posicao, type: a.type, resultado: "espera", espera: { minutos: c.timeout_minutes, resposta: true } });
    } else if (a.type === "finish") {
      passos.push({ posicao, type: a.type, resultado: "fim" });
      break;
    } else {
      passos.push({ posicao, type: a.type, resultado: "rodaria" });
    }
  }
  return { casa: true, passos };
}
