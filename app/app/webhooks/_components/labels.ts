/**
 * Labels pt-br congelados da aba Automações (UI-T3). Fonte única — a timeline
 * de atividade (UI-T4) importa os mesmos mapas, nunca redeclara os textos.
 */
import type { TRIGGER_EVENTS } from "@/lib/schemas/webhooks";

export type TriggerEvent = (typeof TRIGGER_EVENTS)[number];
export type ActionType =
  | "create_or_move_lead"
  | "send_whatsapp_message"
  | "send_ai_message"
  | "add_tag"
  | "assign_owner"
  | "call_webhook"
  | "start_automation"
  | "create_task"
  | "apply_task_plan"
  | "wait"
  | "wait_for_reply"
  | "finish";

export const TRIGGER_LABELS: Record<TriggerEvent, string> = {
  "form.submitted": "Quando um formulário for enviado",
  "lead.created": "Quando entrar um contato novo (webhook)",
  "lead.stage_changed": "Quando um lead mudar de etapa",
  // #1528 — os quatro que nascem do trigger do banco e valem para todo caminho
  // que termina num UPDATE do lead (arraste, botão, lote, IA, o mover da
  // automação). Criar já ganho/perdido ou já com dono NÃO emite: o trigger
  // retorna cedo no INSERT. A frase diz o DESFECHO, que é
  // o que quem integra escuta — não o botão que a pessoa apertou.
  "lead.won": "Quando um lead for ganho",
  "lead.lost": "Quando um lead for perdido",
  "lead.reopened": "Quando um lead encerrado for reaberto",
  "lead.assigned": "Quando o responsável do lead mudar",
  "message.received": "Quando chegar mensagem no WhatsApp",
  // A frase é do ponto de vista de quem RECEBE o aviso: a falha é do envio, e
  // é ela que manda o integrador verificar. "não for entregue" cobre os dois
  // caminhos que emitem (recusa da plataforma e pré-voo), sem prometer que a
  // causa é sempre a mesma.
  "message.failed": "Quando uma mensagem não for entregue",
  "lead.tag_added": "Quando um lead ganhar uma tag",
  "contact.tag_added": "Quando um contato ganhar uma tag",
  // A frase evita "agendamento criado", que não diz ao operador o que ele vê na
  // agenda: um horário marcado pode nascer pendente (o tipo pede confirmação) ou
  // já confirmado, e os dois caem aqui.
  "appointment.created": "Quando um horário for marcado",
  "appointment.confirmed": "Quando um horário pendente for confirmado",
  "appointment.rescheduled": "Quando um horário for remarcado",
  "appointment.cancelled": "Quando um horário for cancelado",
  // O desfecho (#1612): a frase diz o que a EQUIPE registrou na tela —
  // "compareceu" e "faltou" são os botões Realizado/Faltou do histórico, e
  // usar outro vocabulário aqui faria o operador procurar o gatilho que já viu.
  "appointment.completed": "Quando alguém comparecer ao compromisso",
  "appointment.no_show": "Quando alguém faltar ao compromisso",
  "contact.birthday": "No aniversário de um contato",
  // A frase diz o que a regra vê ("uma data do funil"), e não o que o operador
  // escreveu — o campo é escolhido embaixo, e o mesmo rótulo serve para "data
  // do casamento", "vencimento" e "data da prova".
  "lead.date_field_due": "Quando faltarem N dias para uma data do funil",
  // #1540 — gatilhos por TEMPO: a frase diz a DURAÇÃO, e os detalhes (N, direção,
  // funil) ficam embaixo, na configuração da regra.
  "lead.silent_for": "Quando ficar N dias sem mensagem",
  "lead.stage_stale": "Quando um lead ficar N dias na mesma etapa",
  "conversation.silent_for": "Quando o cliente ficar um tempo sem responder",
  "automation.manual": "Quando o agente de IA ou outra automação iniciar",
};

export const ACTION_LABELS: Record<ActionType, string> = {
  create_or_move_lead: "Criar/mover lead no funil",
  send_whatsapp_message: "Enviar mensagem no WhatsApp",
  send_ai_message: "Mensagem escrita pela IA",
  add_tag: "Adicionar tag",
  assign_owner: "Definir responsável pelo lead",
  call_webhook: "Avisar outro sistema (webhook)",
  start_automation: "Iniciar outra automação",
  // #1540 — a ação que não fala com o cliente: o lembrete é da equipe.
  create_task: "Criar tarefa interna (sem mensagem ao cliente)",
  // #1752 — a SEQUÊNCIA em vez do lembrete único: aplica um plano salvo em
  // Tarefas › Planos ao negócio, criando as N tarefas de uma vez e na ordem.
  apply_task_plan: "Aplicar um plano de tarefas ao lead",
  // 0743 — as ações de ESPERA: pausam a regra e a retomam sozinhas.
  wait: "Aguardar um tempo",
  wait_for_reply: "Aguardar a resposta do cliente",
  finish: "Encerrar a automação",
};

/**
 * Palavras que também acham a opção na busca dos seletores (acento e caixa são
 * ignorados; erro de digitação também). Só o que o nome sozinho não diz.
 */
export const SINONIMOS_DE_ACAO: Partial<Record<ActionType, string>> = {
  create_or_move_lead: "funil pipeline kanban mudar fase estágio avançar movimentar etapa",
  send_whatsapp_message: "whatsapp zap chat comunicação notificação follow-up disparo texto enviar",
  send_ai_message: "ia inteligência artificial agente luna robô",
  add_tag: "etiqueta marcador label classificar categorizar",
  assign_owner: "distribuir responsável vendedor atendente equipe designar dono operador",
  call_webhook: "http integração api requisição outro sistema avisar",
  start_automation: "encadear cadência sequência follow-up fluxo",
  create_task: "task atividade to-do lembrete interno pendência checklist",
  apply_task_plan: "plano tarefas sequência checklist",
  wait: "esperar espera delay pausa intervalo tempo temporizador minutos horas dias",
  wait_for_reply: "responder resposta retorno cliente respondeu aguardar mensagem",
  finish: "fim parar terminar concluir desfecho",
};

export const SINONIMOS_DE_GATILHO: Partial<Record<TriggerEvent, string>> = {
  "form.submitted": "form resposta landing page site inscrição cadastro captação preenchido envio",
  "lead.created": "novo cadastro contato oportunidade entrada prospect formulário",
  "lead.stage_changed": "funil pipeline mudança mover movimentação estágio fase kanban",
  "lead.won": "venda ganho fechado conversão concluída",
  "lead.lost": "perda perdido recusado cancelado",
  "message.received": "whatsapp resposta mensagem recebida cliente falou",
  "lead.silent_for": "follow-up inatividade ausência retorno silêncio lembrete sem resposta",
  "lead.stage_stale": "parado travado estagnado sem movimento",
  "conversation.silent_for": "follow-up silêncio conversa parada sumiu vácuo minutos horas inatividade remarketing",
  "automation.manual": "manual agente ia iniciar encadear sob demanda",
  "appointment.created": "agenda agendamento reunião consulta marcado",
  "appointment.no_show": "faltou falta ausência não compareceu",
  "contact.birthday": "aniversário nascimento parabéns",
};
