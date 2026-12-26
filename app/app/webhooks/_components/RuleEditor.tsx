"use client";
import * as React from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Combobox } from "@/components/ui/combobox";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Plus, Trash, CaretUp, CaretDown } from "@/lib/ui/icons";
import { acoesQueFechamLaco, createAutomationRuleSchema, TRIGGER_EVENTS } from "@/lib/schemas/webhooks";
import {
  DIAS_MAX,
  DIAS_MIN,
  GATILHO_DE_DATA_DO_FUNIL,
  configDoGatilhoDeData,
} from "@/lib/automation/gatilho-de-data-do-funil";
import {
  DIRECOES_DO_SILENCIO,
  GATILHO_CONVERSA_PARADA,
  GATILHO_ETAPA_PARADA,
  GATILHO_SILENCIO,
  configDaEtapaParada,
  configDoSilencio,
  type DirecaoDoSilencio,
} from "@/lib/automation/gatilhos-de-tempo";
import { configAoSalvarDaTela } from "@/lib/automation/config-ao-salvar";
import { camposDoFunil } from "@/lib/leads/campos-do-funil";
import {
  useCreateAutomationRule,
  useUpdateAutomationRule,
  type AutomationRuleRow,
} from "@/hooks/webhooks/useAutomationRules";
import { usePipelines, usePipelineStages, useWebhookSources } from "@/hooks/webhooks/useWebhookSources";
import { useForms } from "@/hooks/forms/useForms";
import {
  TRIGGER_LABELS,
  ACTION_LABELS,
  SINONIMOS_DE_ACAO,
  SINONIMOS_DE_GATILHO,
  type TriggerEvent,
  type ActionType,
} from "./labels";
import { ActionConfigForm, defaultActionConfig, type ActionItem } from "./ActionConfigForm";
import { ResumoDaAutomacao } from "./ResumoDaAutomacao";
import {
  CONVERSA_PARADA_PADRAO,
  ConfigDaConversaParada,
  conversaParadaDaTela,
  conversaParadaParaTela,
} from "./ConfigDaConversaParada";
import { TestarAutomacao } from "@/app/app/automations/_components/TestarAutomacao";
import {
  CondicoesEditor,
  linhaCompleta,
  semValor,
  type CampoCurado,
} from "./CondicoesEditor";
import { useT } from "@/hooks/i18n/useT";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  rule: AutomationRuleRow | null;
  /**
   * `painel` (padrão): a gaveta lateral de sempre. `pagina`: o mesmo editor em
   * tela cheia, com o resumo da regra ao lado — é o que a página Automações usa.
   */
  modo?: "painel" | "pagina";
  /** Preenche o formulário de uma regra NOVA (template). Ignorado ao editar. */
  modelo?: ModeloDeAutomacao | null;
}

type Op = "eq" | "neq" | "contains" | "gte" | "lte" | "exists" | "not_exists";

interface ConditionRow {
  field: string;
  op: Op;
  value: string;
}

/** O "Só se" e o "se falhar" de uma ação — ficam ao lado do `config` e sobrevivem à edição dele. */
interface EnvelopeDaAcao {
  only_if?: { conditions: ConditionRow[]; logic?: "and" | "or" };
  on_error?: "stop" | "continue";
}
type AcaoDoEditor = ActionItem & EnvelopeDaAcao;

/** O que um template entrega ao editor: tudo menos o que a pessoa ainda escolhe (canal, agente, etapa...). */
export interface ModeloDeAutomacao {
  name: string;
  trigger_event: TriggerEvent;
  conditions?: ConditionRow[];
  condition_logic?: "and" | "or";
  actions: AcaoDoEditor[];
  trigger_config?: Record<string, unknown>;
}

type CuratedField = CampoCurado;

const LEAD_FIELDS: CuratedField[] = [
  { value: "lead.title", label: "Nome do lead", op: "eq" },
  { value: "lead.products", label: "Produtos do lead", op: "contains", lista: true },
  { value: "lead.tags", label: "Tags do lead", op: "contains", lista: true },
  // utm_* entram pelo webhook em source_metadata (decisão da rota inbound),
  // não em custom_fields — o path aqui tem que apontar pra onde o dado mora.
  { value: "lead.source_metadata.utm_source", label: "Origem (utm_source)", op: "eq" },
  // Os quatro níveis que a ficha do contato mostra, com as MESMAS palavras —
  // dois vocabulários para o mesmo dado fariam o operador montar a regra sobre
  // um campo e ler o resultado em outro.
  { value: "lead.source_metadata.utm_campaign", label: "Campanha (utm_campaign)", op: "eq" },
  { value: "lead.source_metadata.utm_adset", label: "Conjunto (utm_adset)", op: "eq" },
  { value: "lead.source_metadata.utm_ad", label: "Anúncio (utm_ad)", op: "eq" },
  {
    value: "lead.source_metadata.utm_placement",
    label: "Posicionamento (utm_placement)",
    op: "eq",
  },
];
const STAGE_FIELD: CuratedField = {
  value: "event.to_stage_id",
  label: "Etapa de destino",
  op: "eq",
  kind: "stage",
};
const MESSAGE_FIELDS: CuratedField[] = [
  { value: "event.body_preview", label: "Texto da mensagem", op: "contains" },
  { value: "contact.tags", label: "Tags do contato", op: "contains", lista: true },
];
const CONTACT_FIELDS: CuratedField[] = [
  { value: "contact.tags", label: "Tags do contato", op: "contains", lista: true },
  { value: "contact.name", label: "Nome do contato", op: "contains" },
];
const TAG_ADDED_FIELD: CuratedField = {
  value: "event.added_tags",
  label: "Tag adicionada",
  op: "contains",
  lista: true,
};

/**
 * O tipo vem do PAYLOAD, não da linha do compromisso, e é de propósito: a linha
 * guarda `event_type_id`, um uuid que ninguém digita numa condição. O nome
 * viajou no evento justamente para caber aqui, e `contém` resolve o caso real
 * ("Manutenção" pega as três).
 */
const AGENDAMENTO_FIELDS: CuratedField[] = [
  { value: "event.event_type_name", label: "Tipo de atendimento", op: "contains" },
  { value: "contact.tags", label: "Tags do contato", op: "contains", lista: true },
];

/** Conversa parada: o contato, e o negócio aberto dele quando houver. */
const CONVERSA_PARADA_FIELDS: CuratedField[] = [
  ...CONTACT_FIELDS,
  ...LEAD_FIELDS,
  { value: "lead.stage_id", label: "Etapa do lead", op: "eq", kind: "stage" },
];

// ponytail: etapa de destino usa o funil default (cobre o caso comum de 1
// funil); se o produto ganhar múltiplos funis relevantes aqui, trocar por um
// seletor de funil antes do de etapa.
const CURATED_FIELDS: Record<TriggerEvent, CuratedField[]> = {
  "lead.created": LEAD_FIELDS,
  "lead.stage_changed": [...LEAD_FIELDS, STAGE_FIELD],
  // #1528 — os quatro do encerramento/reabertura/atribuição: as condições são
  // as do NEGÓCIO (é dele o desfecho). O motivo da perda não é condição — quem
  // filtra por motivo de perda filtra o campo livre na própria etapa/linha; o
  // que dá para filtrar aqui é o que o lead é (funil, tags, origem).
  "lead.won": LEAD_FIELDS,
  "lead.lost": LEAD_FIELDS,
  "lead.reopened": LEAD_FIELDS,
  "lead.assigned": LEAD_FIELDS,
  "message.received": MESSAGE_FIELDS,
  // O que a regra quer filtrar numa falha é o MOTIVO (só o 131047, só o
  // timeout) e de QUEM é o contato — `event.erro.codigo` é o mesmo valor que a
  // coluna `messages.error_code` grava, então quem compara com o webhook da
  // Meta compara com o mesmo texto aqui.
  "message.failed": [
    { value: "event.erro.codigo", label: "Código do erro", op: "eq" },
    { value: "contact.tags", label: "Tags do contato", op: "contains", lista: true },
  ],
  "lead.tag_added": [...LEAD_FIELDS, TAG_ADDED_FIELD],
  "contact.tag_added": [TAG_ADDED_FIELD],
  "appointment.created": AGENDAMENTO_FIELDS,
  "appointment.confirmed": AGENDAMENTO_FIELDS,
  "appointment.rescheduled": AGENDAMENTO_FIELDS,
  "appointment.cancelled": AGENDAMENTO_FIELDS,
  // Mesmos campos dos irmãos (#1612): quem filtra o desfecho quer filtrar por
  // QUEM é o contato e de QUEM é o atendimento — "só a Limpeza, e só quem tem
  // a tag cliente". A situação em si NÃO vira condição: ela é o gatilho. Um
  // gatilho "compareceu" com a condição "situação = compareceu" é uma regra
  // que só pode ser verdadeira, e que parece filtro sem filtrar nada.
  "appointment.completed": AGENDAMENTO_FIELDS,
  "appointment.no_show": AGENDAMENTO_FIELDS,
  // O aniversário não tem campo próprio para filtrar: o que a organização quer
  // decidir é sobre QUEM faz aniversário, e não sobre a data. Por isso os campos
  // são os do contato — "só quem tem a tag cliente", tipicamente.
  "contact.birthday": CONTACT_FIELDS,
  // Sem funil o envio não tem lead: as condições que sempre funcionam são as do contato.
  "form.submitted": CONTACT_FIELDS,
  // A data do funil dispara sobre o NEGÓCIO, então as condições são as do lead:
  // "só os que estão com a etiqueta vip", "só o que veio do Instagram". O
  // campo de data em si NÃO entra como condição — quem o escolhe é a
  // configuração do gatilho, logo acima.
  "lead.date_field_due": LEAD_FIELDS,
  // #1540 — gatilhos por TEMPO: o N e a direção são da CONFIGURAÇÃO do gatilho,
  // não da condição. Como condição sobra o que a regra sempre quis filtrar —
  // funil (via etapa/tags) e tags do contato.
  "lead.silent_for": LEAD_FIELDS,
  "lead.stage_stale": [...LEAD_FIELDS, STAGE_FIELD],
  "conversation.silent_for": CONVERSA_PARADA_FIELDS,
  // Início manual: o contato e o negócio aberto dele, como na conversa parada.
  "automation.manual": CONVERSA_PARADA_FIELDS,
};

/**
 * O que a regra de data precisa guardar além do gatilho (#989). Os campos do
 * funil são a CHAVE (`pipelines.settings.fields[].key`), não o rótulo: é a
 * chave que endereça o valor em `crm_leads.custom_fields`, e é por ela que a
 * varredura procura.
 */
interface ConfigDaData {
  pipeline_id: string;
  campo: string;
  dias: string;
}

const DIAS_PADRAO = "7";

/**
 * Sentinela dos seletores de recorte (#2483).
 *
 * O Radix recusa `SelectItem` com `value=""`, então "sem filtro" viaja como um
 * valor nomeado e vira `null` na hora de gravar (e `""` no estado, que é o
 * mesmo "todos/qualquer" da limpeza).
 */
const TODOS_OS_FUNIS = "__todos_os_funis__";
const QUALQUER_ETAPA = "__qualquer_etapa__";

/**
 * O que os gatilhos por TEMPO (#1540) guardam além do nome deles: N dias, de
 * QUEM é o silêncio (só no `lead.silent_for`).
 *
 * Mesmo desenho da `ConfigDaData` — o leitor é o MESMO que a varredura usa, e
 * se ele não reconhecer o que está guardado a tela não inventa nada.
 */
interface ConfigDoTempo {
  dias: string;
  direcao: DirecaoDoSilencio;
  /**
   * O recorte da varredura (#2483): `""` = todos os funis. A tela passou a
   * DESENHAR o filtro que antes só a API sabia gravar — e a gravá-lo de novo.
   */
  pipeline_id: string;
  /** Recorte da etapa, só no gatilho de etapa parada: `""` = qualquer etapa. */
  stage_id: string;
}

const QUALQUER_FONTE = "__qualquer_fonte__";
const QUALQUER_FORMULARIO = "__qualquer_formulario__";

const limparLinha = (c: ConditionRow) => ({ field: c.field.trim(), op: c.op, value: semValor(c.op) ? "" : c.value.trim() });

/** Tira da ação o que a tela não deve gravar: "Só se" sem nenhuma linha completa vira ausência. */
function limparAcao(a: AcaoDoEditor): AcaoDoEditor {
  const { only_if, ...resto } = a;
  const linhas = (only_if?.conditions ?? []).filter(linhaCompleta).map(limparLinha);
  return linhas.length
    ? { ...resto, only_if: { conditions: linhas, logic: only_if?.logic ?? "and" } }
    : (resto as AcaoDoEditor);
}

/** O que a regra sabe sobre a espera: só vale depois de uma ação "Aguardar a resposta". */
const CAMPOS_DO_PASSO: CuratedField[] = [
  { value: "state.resposta_recebida", label: "O cliente respondeu", op: "eq", kind: "bool", sinonimos: "resposta retorno respondeu" },
  { value: "state.ultima_resposta", label: "Texto da resposta do cliente", op: "contains", sinonimos: "mensagem resposta" },
];

export function RuleEditor({ open, onOpenChange, rule, modo = "painel", modelo = null }: Props) {
  const t = useT();
  const isEdit = !!rule;
  const [name, setName] = React.useState("");
  const [triggerEvent, setTriggerEvent] = React.useState<TriggerEvent | "">("");
  const [conditions, setConditions] = React.useState<ConditionRow[]>([]);
  const [conditionLogic, setConditionLogic] = React.useState<"and" | "or">("and");
  // `settings` guarda a política (parar se responder / se a equipe assumir).
  const [settings, setSettings] = React.useState<Record<string, unknown>>({});
  const [actions, setActions] = React.useState<AcaoDoEditor[]>([]);
  const [configDaData, setConfigDaData] = React.useState<ConfigDaData>({
    pipeline_id: "",
    campo: "",
    dias: DIAS_PADRAO,
  });
  const [configDoTempo, setConfigDoTempo] = React.useState<ConfigDoTempo>({
    dias: DIAS_PADRAO,
    direcao: "da_equipe",
    pipeline_id: "",
    stage_id: "",
  });
  const [conversaParada, setConversaParada] = React.useState(CONVERSA_PARADA_PADRAO);
  const [webhookSourceId, setWebhookSourceId] = React.useState(QUALQUER_FONTE);
  const [formId, setFormId] = React.useState(QUALQUER_FORMULARIO);

  // Alterações não salvas (só na página): o `passo` sobe quando o formulário é
  // preenchido a partir da regra/modelo, e a foto de referência é tirada DEPOIS
  // disso — assim, abrir uma regra não a deixa "suja".
  const [passo, setPasso] = React.useState(0);
  const [referencia, setReferencia] = React.useState<string | null>(null);
  const passoVisto = React.useRef(0);
  const saiu = React.useRef(false);
  const [confirmandoSaida, setConfirmandoSaida] = React.useState(false);
  const chave = JSON.stringify([
    name, triggerEvent, conditions, conditionLogic, actions, configDaData, configDoTempo, webhookSourceId, formId,
    conversaParada, settings,
  ]);
  React.useEffect(() => {
    if (passoVisto.current === passo) return;
    passoVisto.current = passo;
    setReferencia(chave);
  }, [passo, chave]);
  const sujo = modo === "pagina" && referencia !== null && chave !== referencia;
  React.useEffect(() => {
    if (!sujo) return;
    const avisar = (e: BeforeUnloadEvent) => {
      if (saiu.current) return;
      e.preventDefault();
    };
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [sujo]);

  const create = useCreateAutomationRule();
  const update = useUpdateAutomationRule();
  const saving = create.isPending || update.isPending;

  const { data: pipelinesRes } = usePipelines();
  const { data: sourcesRes } = useWebhookSources();
  const webhookSources = sourcesRes?.data ?? [];
  const { data: formularios } = useForms();
  const defaultPipeline =
    pipelinesRes?.data?.find((p) => p.is_default) ?? pipelinesRes?.data?.[0] ?? null;
  const { data: boardRes } = usePipelineStages(defaultPipeline?.id ?? null);
  const stages = boardRes?.data?.stages ?? [];
  // As etapas do funil escolhido no bloco de TEMPO (#2483): segundo consumidor
  // do MESMO hook, com o funil do formulário em vez do padrão.
  const { data: boardDoTempo } = usePipelineStages(configDoTempo.pipeline_id || null);
  const etapasDoTempo = boardDoTempo?.data?.stages ?? [];

  React.useEffect(() => {
    if (!open) return;
    // Regra nova a partir de um template: o formulário nasce preenchido, e nada é
    // salvo até a pessoa salvar.
    const base = rule ?? (modelo ? { ...modelo, conditions: modelo.conditions ?? [], settings: {} } : null);
    setName(base?.name ?? "");
    setTriggerEvent((base?.trigger_event as TriggerEvent) ?? "");
    setConditions(base?.conditions?.map((c) => ({ field: c.field, op: c.op, value: c.value })) ?? []);
    setConditionLogic(
      ((base as { condition_logic?: "and" | "or" } | null)?.condition_logic ?? "and") === "or" ? "or" : "and",
    );
    setSettings(((base as { settings?: Record<string, unknown> } | null)?.settings ?? {}) as Record<string, unknown>);
    setActions((base?.actions as AcaoDoEditor[] | undefined) ?? []);
    const sourceId = (rule?.trigger_config ?? modelo?.trigger_config)?.webhook_source_id;
    setWebhookSourceId(typeof sourceId === "string" ? sourceId : QUALQUER_FONTE);
    const formGravado = (rule?.trigger_config ?? modelo?.trigger_config)?.form_id;
    setFormId(typeof formGravado === "string" ? formGravado : QUALQUER_FORMULARIO);
    // A configuração salva volta pelo MESMO leitor que a varredura usa: se ela
    // não reconhece o que está guardado, a tela não inventa nada e o operador
    // reescolhe — em vez de a tela mostrar um funil que o cron ignora.
    const configGravada = rule?.trigger_config ?? modelo?.trigger_config;
    const guardada = configDoGatilhoDeData(configGravada);
    setConfigDaData(
      guardada
        ? {
            pipeline_id: guardada.pipeline_id,
            campo: guardada.campo,
            dias: String(guardada.dias),
          }
        : { pipeline_id: "", campo: "", dias: DIAS_PADRAO },
    );
    setConversaParada(conversaParadaParaTela(configGravada));
    const silencioGuardado = configDoSilencio(configGravada);
    const etapaGuardada = configDaEtapaParada(configGravada);
    const tempoGuardado = silencioGuardado ?? etapaGuardada;
    setConfigDoTempo({
      dias: tempoGuardado ? String(tempoGuardado.dias) : DIAS_PADRAO,
      direcao: silencioGuardado ? silencioGuardado.direcao : "da_equipe",
      // A tela agora MOSTRA o recorte gravado (#2483): `""` quando não há, que
      // é o mesmo "todos/qualquer" da limpeza. Nada é inventado.
      pipeline_id: tempoGuardado?.pipeline_id ?? "",
      stage_id: etapaGuardada?.stage_id ?? "",
    });
    setPasso((p) => p + 1);
  }, [open, rule, modelo]);

  const curatedFields = triggerEvent ? CURATED_FIELDS[triggerEvent] : [];
  const ehGatilhoDeData = triggerEvent === GATILHO_DE_DATA_DO_FUNIL;
  const ehGatilhoDeTempo =
    triggerEvent === GATILHO_SILENCIO || triggerEvent === GATILHO_ETAPA_PARADA;
  const ehGatilhoDeNovoContato = triggerEvent === "lead.created";
  const ehGatilhoDeFormulario = triggerEvent === "form.submitted";
  const camposDeData = camposDoFunil(
    (pipelinesRes?.data ?? []).find((p) => p.id === configDaData.pipeline_id)?.settings ?? null,
  ).filter((campo) => campo.type === "date");

  const addAction = (type: ActionType) => {
    setActions((prev) => [...prev, defaultActionConfig(type)]);
  };

  const mudarAcao = (idx: number, patch: Partial<EnvelopeDaAcao>) =>
    setActions((prev) => prev.map((a, i) => (i === idx ? { ...a, ...patch } : a)));

  const removeAction = (idx: number) => {
    setActions((prev) => prev.filter((_, i) => i !== idx));
  };

  const moveAction = (idx: number, dir: -1 | 1) => {
    setActions((prev) => {
      const next = [...prev];
      const target = idx + dir;
      if (target < 0 || target >= next.length) return prev;
      const a = next[idx];
      const b = next[target];
      if (!a || !b) return prev;
      next[idx] = b;
      next[target] = a;
      return next;
    });
  };

  const onSubmit = async (ativar = false) => {
    const payload = {
      name,
      trigger_event: triggerEvent,
      conditions: conditions.filter(linhaCompleta).map(limparLinha),
      condition_logic: conditionLogic,
      settings,
      actions: actions.map(limparAcao),
      // `Number("")` é 0 — o que gravaria "avisar no dia" para quem não
      // digitou nada. O campo vazio vira `NaN`, que o schema recusa com a
      // mensagem certa em vez de aceitar um zero silencioso.
      //
      // As duas ramificações preservam o que a tela NÃO edita (issue #2483):
      // o `pipeline_id`/`stage_id` gravados pela API sobrevivem ao salvar. Ver
      // `configAoSalvarDaTela`.
      trigger_config: ehGatilhoDeData
        ? configAoSalvarDaTela({
            gatilhoDaRegra: rule?.trigger_event,
            configDaRegra: rule?.trigger_config,
            gatilhoDaTela: triggerEvent,
            configDaTela: {
              pipeline_id: configDaData.pipeline_id,
              campo: configDaData.campo,
              dias: configDaData.dias.trim() === "" ? Number.NaN : Number(configDaData.dias),
            },
          })
        : triggerEvent === GATILHO_CONVERSA_PARADA
          ? conversaParadaDaTela(conversaParada)
          : ehGatilhoDeTempo
          ? configAoSalvarDaTela({
              gatilhoDaRegra: rule?.trigger_event,
              configDaRegra: rule?.trigger_config,
              gatilhoDaTela: triggerEvent,
              configDaTela: {
                // O mesmo cuidado do gatilho de data: campo vazio vira NaN e o
                // schema recusa com a mensagem certa, em vez de gravar N=0.
                dias: configDoTempo.dias.trim() === "" ? Number.NaN : Number(configDoTempo.dias),
                ...(triggerEvent === GATILHO_SILENCIO ? { direcao: configDoTempo.direcao } : {}),
                // O recorte da varredura (#2483): a tela DESENHA e GRAVA o funil
                // (nos dois gatilhos de tempo) e a etapa (só no de etapa
                // parada). "" = todos/qualquer, que a API guarda como `null`.
                pipeline_id: configDoTempo.pipeline_id || null,
                ...(triggerEvent === GATILHO_ETAPA_PARADA
                  ? { stage_id: configDoTempo.stage_id || null }
                  : {}),
              },
            })
          : ehGatilhoDeNovoContato
            ? configAoSalvarDaTela({
                gatilhoDaRegra: rule?.trigger_event,
                configDaRegra: rule?.trigger_config,
                gatilhoDaTela: triggerEvent,
                configDaTela: {
                  webhook_source_id: webhookSourceId === QUALQUER_FONTE ? null : webhookSourceId,
                },
              })
            : ehGatilhoDeFormulario
              ? { form_id: formId === QUALQUER_FORMULARIO ? null : formId }
              : {},
    };
    const parsed = createAutomationRuleSchema.safeParse(payload);
    if (!parsed.success) {
      toast.error(t(parsed.error.issues[0]?.message ?? "Revise os campos da automação."));
      return;
    }
    try {
      let id = rule?.id;
      if (rule) {
        await update.mutateAsync({ id: rule.id, ...parsed.data, ...(ativar ? { is_active: true } : {}) });
      } else {
        // O POST nunca aceita `is_active`: a regra nasce pausada e é ligada em seguida.
        const criada = await create.mutateAsync(parsed.data);
        id = criada.data.id;
        if (ativar) await update.mutateAsync({ id, is_active: true });
      }
      toast.success(
        ativar
          ? t("Automação salva e ligada.")
          : rule
            ? t("Automação atualizada.")
            : t("Automação criada — ligue quando estiver pronta."),
      );
      saiu.current = true;
      onOpenChange(false);
    } catch {
      /* showApiError já mostrou o toast */
    }
  };

  const camposDaAcao = [...curatedFields, ...CAMPOS_DO_PASSO];
  const rotuloDoCampo = (campo: string) => {
    const c = [...curatedFields, ...CAMPOS_DO_PASSO].find((f) => f.value === campo);
    return c ? t(c.label) : campo;
  };
  const opcoesDeAcao = (Object.keys(ACTION_LABELS) as ActionType[])
    // Os gatilhos de ganho/perda/reabertura/responsável não oferecem as ações
    // que regravam o lead: fechariam laço (#1528).
    .filter((actionType) => !acoesQueFechamLaco(triggerEvent, [{ type: actionType }]).length)
    .map((actionType) => ({
      value: actionType,
      label: t(ACTION_LABELS[actionType]),
      sinonimos: SINONIMOS_DE_ACAO[actionType],
    }));
  // Gatilhos de compromisso não têm mais quem os dispare; o vocabulário fica para
  // regras antigas continuarem legíveis.
  const opcoesDeGatilho = TRIGGER_EVENTS.filter(
    (ev) => !ev.startsWith("appointment.") || ev === triggerEvent,
  ).map((ev) => ({
    value: ev,
    label: t(TRIGGER_LABELS[ev]),
    sinonimos: SINONIMOS_DE_GATILHO[ev],
  }));

  const formulario = (
    <div className="space-y-8">
      <div className="space-y-2">
        <Label htmlFor="rule-name">{t("Nome da automação")}</Label>
        <Input
          id="rule-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t("Boas-vindas a contato novo")}
          maxLength={120}
        />
      </div>

      <section className="space-y-2">
        <h3 className="text-lg font-semibold text-text">{t("QUANDO")}</h3>
        <Combobox
          aria-label={t("Gatilho")}
          value={triggerEvent}
          onValueChange={(v) => {
            setTriggerEvent(v as TriggerEvent);
            setConditions([]);
            if (v !== "lead.created") setWebhookSourceId(QUALQUER_FONTE);
            if (v !== "form.submitted") setFormId(QUALQUER_FORMULARIO);
          }}
          placeholder={t("Escolha o gatilho")}
          searchPlaceholder={t("Buscar gatilho…")}
          emptyText={t("Nenhum gatilho encontrado.")}
          options={opcoesDeGatilho}
        />
      {ehGatilhoDeNovoContato ? (
        <div className="space-y-1 rounded-sm border border-border p-3">
          <Label>{t("Fonte do webhook")}</Label>
          <Select value={webhookSourceId} onValueChange={setWebhookSourceId}>
            <SelectTrigger aria-label={t("Fonte do webhook")}>
              <SelectValue placeholder={t("Qualquer fonte")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={QUALQUER_FONTE}>{t("Qualquer fonte")}</SelectItem>
              {webhookSourceId !== QUALQUER_FONTE && !webhookSources.some((source) => source.id === webhookSourceId) ? (
                <SelectItem value={webhookSourceId}>{t("Fonte removida")}</SelectItem>
              ) : null}
              {webhookSources.map((source) => (
                <SelectItem key={source.id} value={source.id}>{source.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            {t("Dispara para todo lead novo, inclusive o que vem de formulário com funil. Escolha uma fonte para valer só para um webhook.")}
          </p>
        </div>
      ) : null}
      {ehGatilhoDeFormulario ? (
        <div className="space-y-1 rounded-sm border border-border p-3">
          <Label>{t("Formulário")}</Label>
          <Select value={formId} onValueChange={setFormId}>
            <SelectTrigger aria-label={t("Formulário")}>
              <SelectValue placeholder={t("Qualquer formulário")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={QUALQUER_FORMULARIO}>{t("Qualquer formulário")}</SelectItem>
              {formId !== QUALQUER_FORMULARIO && formularios && !formularios.some((f) => f.id === formId) ? (
                <SelectItem value={formId}>{t("Formulário removido")}</SelectItem>
              ) : null}
              {(formularios ?? []).map((f) => (
                <SelectItem key={f.id} value={f.id}>
                  {f.is_active ? f.name : `${f.name} (${t("pausado")})`}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            {t("Dispara a cada resposta, também quando a mesma pessoa responde de novo. Um formulário com funil dispara ainda “Quando entrar um contato novo”: não repita a mesma mensagem nas duas.")}
          </p>
        </div>
      ) : null}

      {/* O gatilho de DATA só sabe onde olhar se a regra disser o funil e o
          campo: o campo de data pertence a UM funil. Sem esta escolha a
          regra é salva e nunca dispara — por isso o schema da API também
          a recusa. */}
      {ehGatilhoDeData ? (
        <div className="space-y-3 rounded-sm border border-border p-3">
          <p className="text-sm text-muted-foreground">
            {t(
              "O aviso sai no dia em que faltarem N dias para a data, uma vez por lead. Para avisar DEPOIS da data, use N negativo — -60 confirma a entrega 60 dias após o casamento.",
            )}
          </p>
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex-1 basis-52 space-y-1">
              <Label>{t("Funil do campo")}</Label>
              <Select
                value={configDaData.pipeline_id}
                onValueChange={(v) =>
                  // Trocar de funil zera o campo: a chave de um funil não
                  // existe no outro, e manter a antiga seria gravar uma
                  // regra que não acha o valor.
                  setConfigDaData((prev) => ({ ...prev, pipeline_id: v, campo: "" }))
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder={t("Escolha o funil")} />
                </SelectTrigger>
                <SelectContent>
                  {(pipelinesRes?.data ?? []).map((pipeline) => (
                    <SelectItem key={pipeline.id} value={pipeline.id}>
                      {pipeline.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex-1 basis-52 space-y-1">
              <Label>{t("Campo de data")}</Label>
              <Select
                value={configDaData.campo}
                onValueChange={(v) => setConfigDaData((prev) => ({ ...prev, campo: v }))}
                disabled={camposDeData.length === 0}
              >
                <SelectTrigger>
                  <SelectValue placeholder={t("Escolha o campo")} />
                </SelectTrigger>
                <SelectContent>
                  {camposDeData.map((campo) => (
                    <SelectItem key={campo.key} value={campo.key}>
                      {campo.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="w-40 space-y-1">
              <Label htmlFor="dias-da-data">{t("Faltam N dias")}</Label>
              <Input
                id="dias-da-data"
                type="number"
                inputMode="numeric"
                value={configDaData.dias}
                min={DIAS_MIN}
                max={DIAS_MAX}
                onChange={(e) =>
                  setConfigDaData((prev) => ({ ...prev, dias: e.target.value }))
                }
              />
            </div>
          </div>
          {configDaData.pipeline_id && camposDeData.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              {t(
                "Este funil ainda não tem campo de data. Cadastre um em Funis → Campos personalizados para poder escolhê-lo aqui.",
              )}
            </p>
          ) : null}
        </div>
      ) : null}

      {triggerEvent === GATILHO_CONVERSA_PARADA ? (
        <ConfigDaConversaParada valor={conversaParada} onChange={setConversaParada} />
      ) : null}

      {/* #1540 — os gatilhos por TEMPO: N dias e de quem é o silêncio.
          Sem esta escolha a regra é salva e a
          varredura não sabe onde olhar — por isso o schema da API também
          a recusa. */}
      {ehGatilhoDeTempo ? (
        <div className="space-y-3 rounded-sm border border-border p-3">
          <p className="text-sm text-muted-foreground">
            {triggerEvent === GATILHO_SILENCIO
              ? t(
                  "O lembrete sai quando se passarem N dias sem mensagem na direção escolhida. Chegando mensagem nova, o relógio zera — e um novo silêncio de N dias gera outro lembrete. Nada é enviado ao cliente.",
                )
              : t(
                  "O lembrete sai quando se passarem N dias com o cartão na mesma etapa. Mudando a etapa, o relógio zera. Nada é enviado ao cliente.",
                )}
          </p>
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-40 space-y-1">
              <Label htmlFor="dias-do-tempo">{t("Depois de N dias")}</Label>
              <Input
                id="dias-do-tempo"
                type="number"
                inputMode="numeric"
                value={configDoTempo.dias}
                min={1}
                max={3650}
                onChange={(e) =>
                  setConfigDoTempo((prev) => ({ ...prev, dias: e.target.value }))
                }
              />
            </div>

            {triggerEvent === GATILHO_SILENCIO ? (
              <div className="flex-1 basis-52 space-y-1">
                <Label>{t("Silêncio de")}</Label>
                <Select
                  value={configDoTempo.direcao}
                  onValueChange={(v) =>
                    setConfigDoTempo((prev) => ({
                      ...prev,
                      direcao: v as DirecaoDoSilencio,
                    }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder={t("De quem é o silêncio")} />
                  </SelectTrigger>
                  <SelectContent>
                    {DIRECOES_DO_SILENCIO.map((direcao) => (
                      <SelectItem key={direcao} value={direcao}>
                        {t(
                          direcao === "da_equipe"
                            ? "Da equipe (nós não falamos)"
                            : direcao === "do_cliente"
                              ? "Do cliente (ele não respondeu)"
                              : "De qualquer um",
                        )}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
          </div>

          {/* #2483 — o recorte da varredura, agora DESENHADO. Antes
              desta escolha a regra valia para todos os funis e a tela não
              dizia isso; "Todos os funis"/"Qualquer etapa" voltam a esse
              `null` que a API já grava. */}
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex-1 basis-52 space-y-1">
              <Label>{t("Funil")}</Label>
              <Select
                value={configDoTempo.pipeline_id || TODOS_OS_FUNIS}
                onValueChange={(v) =>
                  setConfigDoTempo((prev) => ({
                    ...prev,
                    pipeline_id: v === TODOS_OS_FUNIS ? "" : v,
                    // Trocar de funil (ou limpar) zera a etapa: uma etapa
                    // não existe no outro funil.
                    stage_id: "",
                  }))
                }
              >
                <SelectTrigger aria-label={t("Funil")}>
                  <SelectValue placeholder={t("Todos os funis")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={TODOS_OS_FUNIS}>{t("Todos os funis")}</SelectItem>
                  {(pipelinesRes?.data ?? []).map((pipeline) => (
                    <SelectItem key={pipeline.id} value={pipeline.id}>
                      {pipeline.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {triggerEvent === GATILHO_ETAPA_PARADA ? (
              <div className="flex-1 basis-52 space-y-1">
                <Label>{t("Etapa")}</Label>
                <Select
                  value={configDoTempo.stage_id || QUALQUER_ETAPA}
                  onValueChange={(v) =>
                    setConfigDoTempo((prev) => ({
                      ...prev,
                      stage_id: v === QUALQUER_ETAPA ? "" : v,
                    }))
                  }
                  disabled={!configDoTempo.pipeline_id}
                >
                  <SelectTrigger aria-label={t("Etapa")}>
                    <SelectValue placeholder={t("Qualquer etapa")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={QUALQUER_ETAPA}>{t("Qualquer etapa")}</SelectItem>
                    {etapasDoTempo.map((etapa) => (
                      <SelectItem key={etapa.id} value={etapa.id}>
                        {etapa.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      </section>

      <section className="space-y-3">
        <h3 className="text-lg font-semibold text-text">{t("SE (opcional)")}</h3>
        <CondicoesEditor
          linhas={conditions}
          onChange={setConditions}
          logica={conditionLogic}
          onLogicaChange={setConditionLogic}
          campos={curatedFields}
          etapas={stages}
          rotuloDoBotao={t("Adicionar condição")}
          desabilitado={!triggerEvent}
        />
      </section>

      <section className="space-y-3">
        <h3 className="text-lg font-semibold text-text">{t("ENTÃO")}</h3>
        {actions.map((action, idx) => (
          <div key={idx} className="space-y-3 rounded-sm border border-border p-3">
            <div className="flex items-center justify-between">
              <p className="font-medium text-text">
                <span className="mr-2 text-muted-foreground">{idx + 1}.</span>
                {t(ACTION_LABELS[action.type])}
              </p>
              <div className="flex items-center gap-1">
                <Button type="button" variant="ghost" size="icon" disabled={idx === 0} onClick={() => moveAction(idx, -1)} aria-label={t("Mover ação para cima")}>
                  <CaretUp />
                </Button>
                <Button type="button" variant="ghost" size="icon" disabled={idx === actions.length - 1} onClick={() => moveAction(idx, 1)} aria-label={t("Mover ação para baixo")}>
                  <CaretDown />
                </Button>
                <Button type="button" variant="ghost" size="icon" onClick={() => removeAction(idx)} aria-label={t("Remover ação")}>
                  <Trash />
                </Button>
              </div>
            </div>
            <ActionConfigForm
              action={action}
              // O "Só se" e o "se falhar" ficam ao lado do config: o formulário
              // devolve só `{type, config}`, e o resto da ação é preservado.
              onChange={(next) => setActions((prev) => prev.map((a, i) => (i === idx ? { ...a, ...next } : a)))}
            />
            <details className="rounded-sm border border-dashed border-border p-2" open={!!action.only_if || action.on_error === "stop"}>
              <summary className="cursor-pointer text-sm text-muted-foreground">
                {t("Só se… / se falhar…")}
              </summary>
              <div className="mt-3 space-y-3">
                <p className="text-sm font-medium text-text">{t("Só executar esta ação se")}</p>
                <CondicoesEditor
                  linhas={action.only_if?.conditions ?? []}
                  onChange={(linhas) =>
                    mudarAcao(idx, {
                      only_if: linhas.length ? { conditions: linhas, logic: action.only_if?.logic ?? "and" } : undefined,
                    })
                  }
                  logica={action.only_if?.logic ?? "and"}
                  onLogicaChange={(logic) => mudarAcao(idx, { only_if: { conditions: action.only_if?.conditions ?? [], logic } })}
                  campos={camposDaAcao}
                  etapas={stages}
                  rotuloDoBotao={t("Adicionar condição a esta ação")}
                />
                <div className="space-y-1">
                  <Label>{t("Se esta ação falhar")}</Label>
                  <Combobox
                    aria-label={t("Se esta ação falhar")}
                    value={action.on_error ?? "continue"}
                    onValueChange={(v) => mudarAcao(idx, { on_error: v === "stop" ? "stop" : undefined })}
                    placeholder={t("Seguir para a próxima")}
                    options={[
                      { value: "continue", label: t("Seguir para a próxima ação") },
                      { value: "stop", label: t("Parar a automação") },
                    ]}
                  />
                </div>
              </div>
            </details>
          </div>
        ))}
        <Combobox
          aria-label={t("Adicionar ação")}
          value=""
          semValorSelecionado
          onValueChange={(v) => addAction(v as ActionType)}
          disabled={actions.length >= 20}
          placeholder={t("Adicionar ação")}
          searchPlaceholder={t("Buscar ação…")}
          emptyText={t("Nenhuma ação encontrada.")}
          options={opcoesDeAcao}
        />
        {actions.some((a) => a.type === "wait" || a.type === "wait_for_reply") ? (
          <div className="space-y-2 rounded-sm border border-border p-3">
            <p className="text-sm font-medium text-text">{t("Enquanto a automação espera")}</p>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={settings.cancelar_ao_responder === true}
                onChange={(e) => setSettings((prev) => ({ ...prev, cancelar_ao_responder: e.target.checked }))}
              />
              {t("Parar se o cliente responder")}
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={settings.cancelar_com_humano === true}
                onChange={(e) => setSettings((prev) => ({ ...prev, cancelar_com_humano: e.target.checked }))}
              />
              {t("Parar se alguém da equipe assumir a conversa")}
            </label>
          </div>
        ) : null}
      </section>

      {!isEdit ? (
        <p className="rounded-sm border border-border bg-muted p-3 text-sm text-muted-foreground">
          {t("A automação nasce pausada. Revise e ligue quando estiver pronta.")}
        </p>
      ) : null}

      <div className="flex flex-wrap justify-end gap-2">
        <Button
          type="button"
          variant="ghost"
          onClick={() => (sujo ? setConfirmandoSaida(true) : onOpenChange(false))}
        >
          {t("Cancelar")}
        </Button>
        {modo === "pagina" ? (
          <>
            <Button type="button" variant={rule?.is_active ? "default" : "secondary"} onClick={() => onSubmit(false)} disabled={saving} carregando={saving}>
              {saving ? t("Salvando…") : isEdit ? t("Salvar alterações") : t("Salvar rascunho")}
            </Button>
            {rule?.is_active ? null : (
              <Button type="button" onClick={() => onSubmit(true)} disabled={saving} carregando={saving}>
                {t("Salvar e ativar")}
              </Button>
            )}
          </>
        ) : (
          <Button type="button" onClick={() => onSubmit(false)} disabled={saving} carregando={saving}>
            {saving ? t("Salvando…") : isEdit ? t("Salvar alterações") : t("Criar automação")}
          </Button>
        )}
      </div>
    </div>
  );

  if (modo === "pagina") {
    return (
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <AlertDialog open={confirmandoSaida} onOpenChange={setConfirmandoSaida}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("Sair sem salvar?")}</AlertDialogTitle>
              <AlertDialogDescription>
                {t("As alterações desta automação ainda não foram salvas e serão perdidas.")}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t("Continuar editando")}</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  saiu.current = true;
                  onOpenChange(false);
                }}
              >
                {t("Sair sem salvar")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        <div>{formulario}</div>
        <div className="space-y-4 lg:sticky lg:top-4 lg:self-start">
          <ResumoDaAutomacao
            gatilho={triggerEvent}
            condicoes={conditions}
            logica={conditionLogic}
            acoes={actions as never}
            rotuloDoCampo={rotuloDoCampo}
          />
          {triggerEvent ? (
            <TestarAutomacao
              regra={() => ({
                trigger_event: triggerEvent,
                conditions: conditions.filter(linhaCompleta).map(limparLinha),
                condition_logic: conditionLogic,
                actions: actions.map(limparAcao),
              })}
            />
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-3xl">
        <SheetHeader>
          <SheetTitle>{isEdit ? t("Editar automação") : t("Nova automação")}</SheetTitle>
          <SheetDescription>
            {t(
              "Monte a regra em três passos: quando algo acontece, opcionalmente confira uma condição, e então dispare uma ou mais ações.",
            )}
          </SheetDescription>
        </SheetHeader>
        <div className="mt-6">{formulario}</div>
      </SheetContent>
    </Sheet>
  );
}
