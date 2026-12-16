/**
 * FLUXO DE FOLLOW-UP → REGRA DE AUTOMAÇÃO.
 *
 * Puro: recebe o fluxo e o que ele precisa do ambiente, devolve a regra e o que
 * não deu para levar. Perda = a regra nasce DESLIGADA, com o motivo escrito.
 *
 * O grafo vira lista: cada caminho de uma condição leva o "Só se" dele, e o fim
 * de um caminho encerra a execução (`finish`) para os de baixo não rodarem.
 * A condição logo depois do gatilho, com o "não" indo direto para o fim, vira o
 * "SE" da regra — conferido uma vez, como no fluxo (a etapa que a própria regra
 * muda depois não desliga os passos seguintes).
 *
 * ponytail: cobre os blocos que os fluxos em uso têm (mensagem, espera, etapa,
 * etiqueta, tarefa, condição, fim). Classificar, repetir, HTTP, extração e
 * afins saem como perda; portar quando um fluxo real precisar.
 */
import type { ActionDef } from "@/lib/automation/run-executor";
import type { RuleCondition } from "@/lib/automation/conditions";
import type { FlowEdge, FlowGraph, FlowNode } from "@/lib/followup/graph-schema";
import { createAutomationRuleSchema } from "@/lib/schemas/webhooks";

export interface FluxoParaConverter {
  name: string;
  handoff_policy: string | null;
  trigger_config: unknown;
  graph: FlowGraph;
}

export interface AmbienteDaConversao {
  /** `stage_id` → `pipeline_id`. */
  funilDaEtapa: ReadonlyMap<string, string>;
  /** O número por onde a regra envia; `null` = há mais de um (ou nenhum). */
  channelSessionId: string | null;
  /** O agente que escreve as mensagens de IA; `null` = indefinido. */
  agentId: string | null;
}

export interface RegraConvertida {
  name: string;
  trigger_event: string;
  trigger_config: Record<string, unknown>;
  conditions: RuleCondition[];
  condition_logic: "and" | "or";
  actions: ActionDef[];
  settings: { cancelar_ao_responder: boolean; cancelar_com_humano: boolean };
}

export interface Conversao {
  regra: RegraConvertida;
  /** Vazio = convertido por inteiro (a regra pode nascer ligada). */
  perdas: string[];
}

type SoSe = { conditions: RuleCondition[]; logic: "and" | "or" };

const CAMPOS: Record<string, string> = { lead_stage: "lead.stage_id", tag: "lead.tags", product: "lead.products" };

export function converterFluxo(fluxo: FluxoParaConverter, ambiente: AmbienteDaConversao): Conversao {
  const perdas = new Set<string>();
  const perder = (motivo: string) => void perdas.add(motivo);
  const gatilho = converterGatilho(fluxo.trigger_config, perder);
  const regra: RegraConvertida = {
    name: fluxo.name.slice(0, 120),
    trigger_event: gatilho.trigger_event,
    trigger_config: gatilho.trigger_config,
    conditions: gatilho.conditions,
    condition_logic: "and",
    actions: [],
    settings: {
      cancelar_ao_responder: (fluxo.trigger_config as { cancel_on_reply?: boolean } | null)?.cancel_on_reply === true,
      // "Pausar" não existe nas regras: parar é o lado seguro (nunca fala por cima da pessoa).
      cancelar_com_humano: fluxo.handoff_policy !== "allow",
    },
  };

  const nos = new Map(fluxo.graph.nodes.map((n) => [n.id, n]));
  const saidas = (id: string) => fluxo.graph.edges.filter((e) => e.source === id);
  const inicio = fluxo.graph.nodes.find((n) => n.type === "trigger");

  const condicaoDe = (check: { field: string; op: string; value: string | number }): RuleCondition | null => {
    const field = CAMPOS[check.field];
    if (!field) return null;
    const value = String(check.value);
    if (check.field === "lead_stage") {
      return check.op === "eq" || check.op === "neq" ? { field, op: check.op, value } : null;
    }
    // `tag` e `product` são listas: "é" e "contém" querem dizer "está entre".
    return check.op === "eq" || check.op === "contains" ? { field, op: "contains", value } : null;
  };

  const andar = (nodeId: string | undefined, soSe: SoSe | null, visitados: ReadonlySet<string>): void => {
    const no = nodeId ? nos.get(nodeId) : undefined;
    if (!no) return;
    if (visitados.has(no.id)) return perder("O fluxo volta a um passo anterior (laço).");
    const vistos = new Set(visitados).add(no.id);
    const push = (a: { type: string; config: Record<string, unknown> }) =>
      regra.actions.push(soSe ? { ...a, only_if: soSe } : a);
    const seguir = () => {
      const [proxima, ...outras] = saidas(no.id);
      if (outras.length) perder(`O passo «${no.label}» tem mais de uma saída.`);
      andar(proxima?.target, soSe, vistos);
    };

    if (no.type === "condition") return condicao(no, soSe, vistos);
    if (no.type === "end") {
      // Fim de um caminho condicionado encerra a execução; o fim do tronco é o próprio fim da lista.
      push({ type: "finish", config: { outcome: no.config.outcome } });
      return;
    }
    const acao = converterNo(no, regra, ambiente, perder);
    for (const a of acao) push(a);
    seguir();
  };

  const condicao = (
    no: Extract<FlowNode, { type: "condition" }>,
    soSe: SoSe | null,
    vistos: ReadonlySet<string>,
  ): void => {
    const saida = saidas(no.id);
    const alvo = (achar: (e: FlowEdge) => boolean) => saida.find(achar)?.target;
    const soTermina = (id: string | undefined) => !id || nos.get(id)?.type === "end";
    const checks = no.config.checks.map(condicaoDe);
    if (checks.some((c) => !c)) return perder(`A condição «${no.label}» usa um campo ou comparação sem equivalente.`);
    if (soSe) return perder(`A condição «${no.label}» está dentro de outra condição.`);

    if (no.config.branching === "per_check") {
      if (!soTermina(alvo((e) => e.condition.type === "always"))) {
        return perder(`A condição «${no.label}» tem passos no caminho "nenhum dos casos".`);
      }
      if (no.config.checks.some((c) => c.field === "lead_stage")) {
        return perder(`A condição «${no.label}» separa caminhos por etapa no meio do fluxo.`);
      }
      no.config.checks.forEach((check, i) => {
        const proximo = alvo((e) => e.condition.type === "branch" && e.condition.branch_id === check.id);
        andar(proximo, { conditions: [checks[i]!], logic: "and" }, vistos);
      });
      return;
    }

    const resultado = (valor: boolean) =>
      alvo((e) =>
        e.condition.type === "cond_result"
          ? e.condition.value === valor
          : e.condition.type === "branch" && e.condition.branch_id === String(valor),
      );
    const sim = resultado(true);
    const nao = resultado(false) ?? alvo((e) => e.condition.type === "always");
    const logica = no.config.combinator;
    const noComeco = regra.actions.length === 0 && regra.conditions.length === 0;
    if (!noComeco || !soTermina(nao)) {
      return perder(`A condição «${no.label}» só tem equivalente no começo do fluxo, com o "não" encerrando.`);
    }
    regra.conditions = checks as RuleCondition[];
    regra.condition_logic = logica;
    andar(sim, null, vistos);
  };

  if (!inicio) perder("O fluxo não tem gatilho.");
  else andar(saidas(inicio.id)[0]?.target, null, new Set([inicio.id]));

  if (!regra.actions.length) perder("Nenhum passo do fluxo tem equivalente.");

  const valida = createAutomationRuleSchema.safeParse(regra);
  if (!valida.success && perdas.size === 0) perder(valida.error.issues[0]?.message ?? "A regra ficou inválida.");

  return { regra, perdas: [...perdas] };
}

function converterGatilho(
  bruto: unknown,
  perder: (m: string) => void,
): Pick<RegraConvertida, "trigger_event" | "trigger_config" | "conditions"> {
  const cfg = (bruto ?? {}) as { kind?: string; params?: Record<string, unknown> };
  const p = cfg.params ?? {};
  const simples = (trigger_event: string) => ({ trigger_event, trigger_config: {}, conditions: [] });
  switch (cfg.kind) {
    case "silence":
      return {
        trigger_event: "conversation.silent_for",
        trigger_config: {
          minutos: p.threshold_minutes,
          maximo_minutos: p.max_silence_minutes ?? null,
          pausa_minutos: p.reentry_pause_minutes ?? 0,
          pausa_base: p.reentry_pause_basis ?? "ultima_mensagem",
          segmentos: p.segments ?? [],
        },
        conditions: [],
      };
    case "stage_change":
      return {
        trigger_event: "lead.stage_changed",
        trigger_config: {},
        conditions: [{ field: "event.to_stage_id", op: "eq", value: String(p.stage_id) }],
      };
    case "lead_created":
      return simples("lead.created");
    case "manual":
      return simples("automation.manual");
    case "appointment_no_show":
      if ((p.event_type_ids as unknown[] | undefined)?.length) {
        perder("O gatilho filtrava por tipo de atendimento: refaça o filtro pelo nome.");
      }
      return simples("appointment.no_show");
    default:
      // `webhook` e afins não têm gatilho igual. Nasce desligada.
      perder("O gatilho do fluxo não existe nas automações: escolha outro antes de ligar.");
      return simples("lead.created");
  }
}

function converterNo(
  no: FlowNode,
  regra: RegraConvertida,
  ambiente: AmbienteDaConversao,
  perder: (m: string) => void,
): Array<{ type: string; config: Record<string, unknown> }> {
  const canal = () => {
    if (!ambiente.channelSessionId) perder("Escolha o número de WhatsApp das mensagens.");
    return ambiente.channelSessionId ?? "";
  };
  switch (no.type) {
    case "action": {
      const c = no.config;
      if (c.mode === "text") return [{ type: "send_whatsapp_message", config: { channel_session_id: canal(), template: c.body } }];
      if (c.mode === "messages") return [{ type: "send_whatsapp_message", config: { channel_session_id: canal(), items: c.items } }];
      if (c.mode === "ai_message") {
        if (!ambiente.agentId) perder("Escolha o agente que escreve as mensagens de IA.");
        if (c.fallback_template_id) perder(`O passo «${no.label}» tinha um modelo pronto de reserva: a automação não envia modelo.`);
        return [{ type: "send_ai_message", config: { agent_id: ambiente.agentId ?? "", channel_session_id: canal(), instruction: c.prompt_hint } }];
      }
      perder(`O passo «${no.label}» envia um modelo pronto: escreva o texto na automação.`);
      return [];
    }
    case "wait": {
      const c = no.config;
      if (c.mode === "fixed") {
        if (c.immune_to_reply && regra.settings.cancelar_ao_responder) {
          perder(`A espera «${no.label}» ignorava respostas; a automação para quando o cliente responde.`);
        }
        return [{ type: "wait", config: { minutes: Math.max(1, Math.round(c.duration_ms / 60_000)) } }];
      }
      if (c.mode === "until" && !c.data) return [{ type: "wait", config: { until_time: c.hora } }];
      perder(`A espera «${no.label}» (data marcada ou escolhida pela IA) não tem equivalente.`);
      return [];
    }
    case "move_lead": {
      const stage = no.config.stage_id;
      const pipeline = ambiente.funilDaEtapa.get(stage);
      if (!pipeline || no.config.aplicar_em) {
        perder(`O passo «${no.label}» aponta um destino que não dá para repetir.`);
        return [];
      }
      return [{ type: "create_or_move_lead", config: { pipeline_id: pipeline, stage_id: stage } }];
    }
    case "edit_lead_tag": {
      const c = no.config;
      if (c.acao === "remove" || c.aplicar_em) {
        perder(`O passo «${no.label}» remove etiqueta ou mira outro registro.`);
        return [];
      }
      return [{ type: "add_tag", config: { tags: c.tags, ...(c.destino ? { destino: c.destino } : {}) } }];
    }
    case "internal_task": {
      const { aplicar_em, ...config } = no.config;
      if (aplicar_em) perder(`A tarefa «${no.label}» mira outro registro.`);
      return [{ type: "create_task", config }];
    }
    default:
      perder(`O passo «${no.label}» não tem equivalente nas automações.`);
      return [];
  }
}
