import type { ModeloDeAutomacao } from "@/app/app/webhooks/_components/RuleEditor";
import type { LinhaDeCondicao as ConditionRow } from "@/app/app/webhooks/_components/CondicoesEditor";

export type CategoriaDeModelo = "Vendas" | "Atendimento" | "Produtividade" | "Relacionamento" | "Clínica";

export interface ModeloDaBiblioteca {
  id: string;
  titulo: string;
  categoria: CategoriaDeModelo;
  descricao: string;
  /** Aparece em "Comece por aqui", na aba Minhas automações. */
  destaque?: boolean;
  modelo: ModeloDeAutomacao;
}

const msg = (template: string) =>
  ({ type: "send_whatsapp_message", config: { channel_session_id: "", template } }) as const;
const tarefa = (titulo: string, dias = 0) =>
  ({
    type: "create_task",
    config: { titulo, vence_em_dias: dias, atribuir_a: "dono_do_lead", prioridade: "medium" },
  }) as const;
const naoRespondeu: { conditions: ConditionRow[]; logic: "and" } = {
  conditions: [{ field: "state.resposta_recebida", op: "eq", value: "false" }],
  logic: "and",
};

/**
 * A biblioteca de templates. Cada um abre o editor PREENCHIDO e não grava nada
 * até a pessoa salvar; o canal, o agente e o responsável ficam em branco porque
 * só ela sabe quais são. Nada aqui é de e-commerce: o CRM não tem evento de
 * carrinho, e um template que nunca dispara é pior que template nenhum.
 */
export const BIBLIOTECA_DE_MODELOS: ModeloDaBiblioteca[] = [
  {
    id: "follow-up-automatico",
    titulo: "Follow-up automático",
    categoria: "Vendas",
    descricao: "Retome o contato com leads que ficaram sem resposta e avise a equipe se ainda não responderam.",
    destaque: true,
    modelo: {
      name: "Follow-up automático",
      trigger_event: "lead.silent_for",
      trigger_config: { dias: 2, direcao: "do_cliente", proteger_pela_agenda: false },
      actions: [
        msg("Olá, {{contact.name}}! Tudo bem? Posso ajudar com alguma dúvida?"),
        { type: "wait_for_reply", config: { timeout_minutes: 1440 } },
        { ...tarefa("Ligar para {{contact.name}}: não respondeu ao follow-up", 0), only_if: naoRespondeu },
      ],
    },
  },
  {
    id: "distribuicao-de-novos-leads",
    titulo: "Definir responsável pelo novo negócio",
    categoria: "Vendas",
    descricao: "Defina quem é dono de cada negócio novo. A distribuição das conversas fica em Distribuição de atendimento.",
    destaque: true,
    modelo: {
      name: "Definir responsável pelo novo negócio",
      trigger_event: "lead.created",
      actions: [{ type: "assign_owner", config: { user_id: "" } }],
    },
  },
  {
    id: "lembrete-de-agendamento",
    titulo: "Lembrete de agendamento",
    categoria: "Atendimento",
    descricao: "Envie uma mensagem quando um horário for marcado, antes de uma reunião, avaliação ou consulta.",
    destaque: true,
    modelo: {
      name: "Lembrete de agendamento",
      trigger_event: "appointment.created",
      actions: [msg("Olá, {{contact.name}}! Passando para lembrar do seu agendamento.")],
    },
  },
  {
    id: "tarefa-ao-mudar-de-etapa",
    titulo: "Tarefa ao mudar de etapa",
    categoria: "Produtividade",
    descricao: "Crie uma tarefa interna quando um lead avançar no funil.",
    modelo: {
      name: "Tarefa ao mudar de etapa",
      trigger_event: "lead.stage_changed",
      conditions: [{ field: "event.to_stage_id", op: "eq", value: "" }],
      actions: [tarefa("Dar andamento ao lead de {{contact.name}}", 1)],
    },
  },
  {
    id: "pos-venda-automatico",
    titulo: "Pós-venda automático",
    categoria: "Relacionamento",
    descricao: "Agradeça pela compra dois dias depois e pergunte como foi a experiência.",
    modelo: {
      name: "Pós-venda automático",
      trigger_event: "lead.won",
      actions: [
        { type: "wait", config: { minutes: 2880 } },
        msg("Obrigado pela preferência, {{contact.name}}! Como foi sua experiência?"),
      ],
    },
  },
  {
    id: "boas-vindas-com-aviso-da-equipe",
    titulo: "Boas-vindas e aviso à equipe",
    categoria: "Atendimento",
    descricao: "Responda um contato novo na hora e crie uma tarefa se ele não responder em uma hora.",
    modelo: {
      name: "Boas-vindas a contato novo",
      trigger_event: "lead.created",
      actions: [
        msg("Olá, {{contact.name}}! Recebemos o seu contato e já vamos te atender."),
        { type: "wait_for_reply", config: { timeout_minutes: 60 } },
        { ...tarefa("Chamar {{contact.name}}: não respondeu às boas-vindas", 0), only_if: naoRespondeu },
      ],
    },
  },
  {
    id: "clinica-reagendar-faltas",
    titulo: "Reagendar quem faltou",
    categoria: "Clínica",
    descricao: "Quando alguém faltar, ofereça novo horário e avise a equipe se não houver resposta em dois dias.",
    modelo: {
      name: "Reagendar quem faltou",
      trigger_event: "appointment.no_show",
      actions: [
        msg("Olá, {{contact.name}}! Sentimos sua falta hoje. Quer escolher um novo horário?"),
        { type: "wait_for_reply", config: { timeout_minutes: 2880 } },
        { ...tarefa("Ligar para {{contact.name}} e reagendar", 0), only_if: naoRespondeu },
      ],
    },
  },
  {
    id: "clinica-retorno-pos-atendimento",
    titulo: "Acompanhar depois do atendimento",
    categoria: "Clínica",
    descricao: "No dia seguinte ao atendimento, pergunte como a pessoa está se sentindo.",
    modelo: {
      name: "Acompanhar depois do atendimento",
      trigger_event: "appointment.completed",
      actions: [
        { type: "wait", config: { minutes: 1440 } },
        msg("Olá, {{contact.name}}! Como você está se sentindo depois do atendimento de ontem?"),
      ],
    },
  },
  {
    id: "clinica-aniversario",
    titulo: "Parabéns no aniversário",
    categoria: "Clínica",
    descricao: "Envie uma mensagem de parabéns no aniversário de cada contato.",
    modelo: {
      name: "Parabéns no aniversário",
      trigger_event: "contact.birthday",
      actions: [msg("Parabéns, {{contact.name}}! Toda a equipe deseja um dia muito especial.")],
    },
  },
  {
    id: "clinica-avaliacao-parada",
    titulo: "Avisar quando o lead parar na etapa",
    categoria: "Clínica",
    descricao: "Crie uma tarefa quando um lead ficar cinco dias na mesma etapa do funil.",
    modelo: {
      name: "Lead parado na etapa",
      trigger_event: "lead.stage_stale",
      trigger_config: { dias: 5, proteger_pela_agenda: true },
      actions: [tarefa("Retomar o contato com {{contact.name}}: parado há 5 dias", 0)],
    },
  },
];

export const modeloPorId = (id: string) => BIBLIOTECA_DE_MODELOS.find((m) => m.id === id);
