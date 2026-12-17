"use client";

import { SeletorDeTags } from "@/components/tags/SeletorDeTags";
import { normalizarTag } from "@/lib/contacts/tag-normalizada";
import { useT } from "@/hooks/i18n/useT";
import { MensagensForm } from "@/app/app/ai/followups/[id]/_components/forms/MensagensForm";
import type { ItemDeEnvio } from "@/lib/followup/graph-schema";
import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";

import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { usePipelines, usePipelineStages } from "@/hooks/webhooks/useWebhookSources";
import { useAgentsList } from "@/hooks/ai/useAgents";
import { channelLabel, useChannelSessions } from "@/hooks/channels/useChannelSessions";
import { useAssignableMembers } from "@/hooks/inbox/useAssignableMembers";
import { useDefaultPipeline } from "@/hooks/pipelines/useDefaultPipeline";
import { camposDoFunil } from "@/lib/leads/campos-do-funil";
import { apiClient } from "@/lib/api/client";
import { useAutomationRules } from "@/hooks/webhooks/useAutomationRules";
import type { PlanoDeTarefas } from "@/lib/tarefas/plano";

export type ActionItem =
  | { type: "create_or_move_lead"; config: { pipeline_id: string; stage_id: string } }
  | { type: "send_whatsapp_message"; config: { channel_session_id: string; template?: string; items?: ItemDeEnvio[] } }
  | {
      type: "send_ai_message";
      config: { agent_id: string; channel_session_id: string; instruction: string };
    }
  | {
      type: "add_tag";
      config: { tags: string[]; destino?: "card" | "contato" };
    }
  | { type: "assign_owner"; config: { user_id: string } }
  | { type: "call_webhook"; config: { url: string; secret?: string; secret_enc?: string; include_owner?: boolean } }
  | { type: "start_automation"; config: { automation_id: string } }
  // #1540 — o lembrete interno: mesmos campos do schema da API e do nó de fluxo.
  | {
      type: "create_task";
      config: {
        titulo: string;
        vence_em_dias: number;
        vence_as?: string;
        atribuir_a: "dono_do_lead" | "ninguem" | { usuario_id: string };
        prioridade: string;
      };
    }
  // #1752 — a SEQUÊNCIA: o plano mora em `organizations.settings.task_plans`,
  // e o editor só escolhe QUAL deles aplicar. `plano_id` é o id do JSON (não
  // uuid) — mesmos campos do schema da API e da ação `apply_task_plan`.
  | { type: "apply_task_plan"; config: { plano_id: string } }
  // 0743 — esperar (prazo em minutos OU hora do dia), esperar a resposta e encerrar.
  | { type: "wait"; config: { minutes?: number; until_time?: string } }
  | { type: "wait_for_reply"; config: { timeout_minutes: number; save_to?: string } }
  | { type: "finish"; config: { outcome: "converted" | "exhausted" | "custom" } };

export function defaultActionConfig(type: ActionItem["type"]): ActionItem {
  switch (type) {
    case "create_or_move_lead":
      return { type, config: { pipeline_id: "", stage_id: "" } };
    case "send_whatsapp_message":
      return { type, config: { channel_session_id: "", template: "" } };
    case "send_ai_message":
      return { type, config: { agent_id: "", channel_session_id: "", instruction: "" } };
    case "add_tag":
      return { type, config: { tags: [] } };
    case "assign_owner":
      return { type, config: { user_id: "" } };
    case "call_webhook":
      return { type, config: { url: "" } };
    case "start_automation":
      return { type, config: { automation_id: "" } };
    // #1540 — o lembrete interno: mesma forma que o schema da API exige.
    case "create_task":
      return {
        type,
        config: { titulo: "", vence_em_dias: 1, atribuir_a: "dono_do_lead", prioridade: "medium" },
      };
    case "apply_task_plan":
      return { type, config: { plano_id: "" } };
    case "wait":
      return { type, config: { minutes: 60 } };
    case "wait_for_reply":
      return { type, config: { timeout_minutes: 1440 } };
    case "finish":
      return { type, config: { outcome: "custom" } };
  }
}

interface FormProps<T> {
  config: T;
  onChange: (config: T) => void;
}

function CreateOrMoveLeadForm({
  config,
  onChange,
}: FormProps<{ pipeline_id: string; stage_id: string }>) {
  const t = useT();
  const { data: pipelinesRes, isLoading: pipelinesLoading } = usePipelines();
  const { data: boardRes, isLoading: stagesLoading } = usePipelineStages(
    config.pipeline_id || null,
  );
  const pipelines = pipelinesRes?.data ?? [];
  const stages = boardRes?.data?.stages ?? [];

  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <div className="space-y-1">
        <Label>{t("Funil")}</Label>
        <Select
          value={config.pipeline_id}
          onValueChange={(v) => onChange({ pipeline_id: v, stage_id: "" })}
          disabled={pipelinesLoading}
        >
          <SelectTrigger>
            <SelectValue placeholder={t("Escolha o funil")} />
          </SelectTrigger>
          <SelectContent>
            {pipelines.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1">
        <Label>{t("Etapa")}</Label>
        <Select
          value={config.stage_id}
          onValueChange={(v) => onChange({ ...config, stage_id: v })}
          disabled={!config.pipeline_id || stagesLoading}
        >
          <SelectTrigger>
            <SelectValue
              placeholder={config.pipeline_id ? "Escolha a etapa" : "Escolha o funil primeiro"}
            />
          </SelectTrigger>
          <SelectContent>
            {stages.map((s) => (
              <SelectItem key={s.id} value={s.id}>
                {s.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}

const TEMPLATE_VARS = [
  { token: "{{nome}}", label: "Nome" },
  { token: "{{telefone}}", label: "Telefone" },
  { token: "{{lead.title}}", label: "Título do lead" },
];

function SendWhatsappForm({
  config,
  onChange,
}: FormProps<{ channel_session_id: string; template?: string; items?: ItemDeEnvio[] }>) {
  const t = useT();
  const { data: sessions } = useChannelSessions();
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);
  // Os campos cadastrados no funil (Configurações › Funis) viram botões: quem
  // monta a mensagem clica em "Serviço" em vez de adivinhar o nome interno. O
  // token é só a chave — `renderTemplate` a resolve em `lead.custom_fields`.
  const pipeline = useDefaultPipeline(true);
  const camposDoFormulario = camposDoFunil(pipeline.data?.pipeline.settings ?? null)
    .filter((f) => !TEMPLATE_VARS.some((v) => v.token === `{{${f.key}}}`))
    .map((f) => ({ token: `{{${f.key}}}`, label: f.label }));

  const insertVar = (token: string) => {
    const el = textareaRef.current;
    const current = config.template ?? "";
    const start = el?.selectionStart ?? current.length;
    const end = el?.selectionEnd ?? current.length;
    const next = current.slice(0, start) + token + current.slice(end);
    onChange({ ...config, template: next });
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + token.length, start + token.length);
    });
  };

  return (
    <div className="space-y-2">
      <div className="space-y-1">
        <Label>{t("Número de WhatsApp")}</Label>
        <Select
          value={config.channel_session_id}
          onValueChange={(v) => onChange({ ...config, channel_session_id: v })}
        >
          <SelectTrigger>
            <SelectValue placeholder={t("Escolha o número")} />
          </SelectTrigger>
          <SelectContent>
            {(sessions ?? []).map((s) => (
              <SelectItem key={s.id} value={s.id} disabled={s.status !== "WORKING"}>
                {channelLabel(s) + (s.status !== "WORKING" ? " — desconectado" : "")}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {(sessions ?? []).some((s) => s.status !== "WORKING") ? (
          <p className="text-xs text-muted-foreground">
            {t("Números desconectados aparecem desabilitados — reconecte em Conexões antes de usar.")}
          </p>
        ) : null}
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={config.items !== undefined}
          onChange={(e) =>
            onChange(
              e.target.checked
                ? {
                    channel_session_id: config.channel_session_id,
                    items: [{ kind: "text", body: config.template ?? "" }],
                  }
                : {
                    channel_session_id: config.channel_session_id,
                    template: config.items?.find((i) => i.kind === "text")?.body ?? "",
                  },
            )
          }
        />
        {t("Várias mensagens ou com anexo (áudio, imagem, documento)")}
      </label>
      {config.items !== undefined ? (
        <MensagensForm
          items={config.items}
          onChange={(c) => {
            if (c.mode === "messages") onChange({ channel_session_id: config.channel_session_id, items: c.items });
          }}
        />
      ) : (
      <div className="space-y-1">
        <Label>{t("Mensagem")}</Label>
        <div className="flex flex-wrap gap-1">
          {[...TEMPLATE_VARS, ...camposDoFormulario].map((v) => (
            <Button
              key={v.token}
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => insertVar(v.token)}
            >
              {v.label}
            </Button>
          ))}
        </div>
        <Textarea
          ref={textareaRef}
          rows={4}
          value={config.template ?? ""}
          onChange={(e) => onChange({ ...config, template: e.target.value })}
          placeholder="Oi {{nome}}, tudo bem?"
        />
        <p className="text-xs text-muted-foreground">
          {/* NÃO cravar "7h e 22h": a janela passou a vir dos ajustes DO NÚMERO
              (Conexões), no fuso da sua organização, e quem a mudou lá veria a
              tela continuar prometendo outro horário. Rótulo visível é contrato. */}
          {t("Respeitamos a janela de envio e o limite diário configurados para esse número em Conexões — fora da janela, a mensagem espera a próxima.")}
        </p>
      </div>
      )}
    </div>
  );
}

/**
 * "Mensagem escrita pela IA" — o agente publicado lê o formulário e escreve.
 *
 * Três campos e uma ordem deliberada: QUEM escreve (o agente, que carrega o
 * tom e o conhecimento do negócio), POR ONDE sai (o número), e — o campo que
 * faz a diferença — O QUE FAZER com o que a pessoa preencheu.
 *
 * Esse terceiro campo é o mesmo desenho do "Instrução para a IA" de um passo de
 * follow-up. Sem ele o agente receberia um punhado de dados e nenhuma tarefa, e
 * escreveria o genérico que qualquer IA escreve. Os exemplos abaixo do campo
 * não são enfeite: eles mostram o NÍVEL de instrução que funciona, que é a
 * dúvida real de quem nunca escreveu prompt.
 */
function SendAiMessageForm({
  config,
  onChange,
}: FormProps<{ agent_id: string; channel_session_id: string; instruction: string }>) {
  const t = useT();
  const { data: agentes } = useAgentsList();
  const { data: sessions } = useChannelSessions();
  const publicados = (agentes ?? []).filter((a) => Boolean(a.published_version_id));
  const semPublicado = (agentes ?? []).length > 0 && publicados.length === 0;

  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <Label>{t("Qual agente escreve")}</Label>
        <Select
          value={config.agent_id}
          onValueChange={(v) => onChange({ ...config, agent_id: v })}
        >
          <SelectTrigger>
            <SelectValue placeholder={t("Escolha o agente")} />
          </SelectTrigger>
          <SelectContent>
            {(agentes ?? []).map((a) => (
              <SelectItem key={a.id} value={a.id} disabled={!a.published_version_id}>
                {a.name + (a.published_version_id ? "" : t(" — não publicado"))}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">
          {semPublicado
            ? t("Nenhum agente está publicado. Publique um em Agentes de IA para poder usá-lo aqui.")
            : t("Ele escreve com o mesmo tom e o mesmo conhecimento que usa no atendimento.")}
        </p>
      </div>

      <div className="space-y-1">
        <Label>{t("Número de WhatsApp")}</Label>
        <Select
          value={config.channel_session_id}
          onValueChange={(v) => onChange({ ...config, channel_session_id: v })}
        >
          <SelectTrigger>
            <SelectValue placeholder={t("Escolha o número")} />
          </SelectTrigger>
          <SelectContent>
            {(sessions ?? []).map((s) => (
              <SelectItem key={s.id} value={s.id} disabled={s.status !== "WORKING"}>
                {channelLabel(s) + (s.status !== "WORKING" ? " — desconectado" : "")}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-1">
        <Label htmlFor="ai-instruction">{t("O que a IA deve fazer com os dados")}</Label>
        <Textarea
          id="ai-instruction"
          rows={4}
          maxLength={1000}
          value={config.instruction}
          onChange={(e) => onChange({ ...config, instruction: e.target.value })}
          placeholder={
            "Ex.: Agradeça o interesse citando o segmento que a pessoa informou, mostre em uma frase " +
            "como a gente resolve a dificuldade que ela descreveu, e pergunte qual o melhor horário para conversar."
          }
        />
        <p className="text-xs text-muted-foreground">
          {t("O agente já sabe que esta é a PRIMEIRA mensagem, enviada logo após a pessoa preencher o formulário, e recebe todas as respostas dela. Diga aqui o que fazer com elas — quanto mais concreto, melhor a mensagem.")}
        </p>
      </div>
    </div>
  );
}

/**
 * `add_tag` (#2498) — as tags, e AGORA o DESTINO delas.
 *
 * O destino é opcional na forma e no efeito: quem nunca mexeu continua sem
 * chave no config e gravando no card, que é o comportamento de sempre. Só quem
 * escolhe "Contato do lead" passa a gravar na caixa que o Inbox consulta — e
 * a tela diz o que acontece quando o lead não tem contato (a ação é ignorada,
 * nunca troca de destino sozinha).
 */
function AddTagForm({
  config,
  onChange,
}: FormProps<{ tags: string[]; destino?: "card" | "contato" }>) {
  const t = useT();
  return (
    <div className="space-y-2">
      <div className="space-y-1">
        <Label>{t("Tags")}</Label>
        <SeletorDeTags
          entidade={config.destino === "contato" ? "contact" : "lead"}
          valor={config.tags}
          // `...config` preserva o destino escolhido: escrever `{ tags }`
          // aqui apagaria a metade da tela que o operador acabou de preencher.
          onChange={(tags) => onChange({ ...config, tags })}
          {...(config.destino === "contato" ? { normalizar: normalizarTag } : {})}
          rotulo={t("Tags")}
        />
      </div>
      <div className="space-y-1">
        <Label>{t("Destino da etiqueta")}</Label>
        <Select
          value={config.destino ?? "card"}
          onValueChange={(v) => onChange({ ...config, destino: v as "card" | "contato" })}
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="card">{t("Card (comportamento atual)")}</SelectItem>
            <SelectItem value="contato">{t("Contato do lead")}</SelectItem>
          </SelectContent>
        </Select>
        {config.destino === "contato" && (
          <p className="text-xs text-muted-foreground">
            {t("Sem contato vinculado, a etiqueta não é aplicada.")}
          </p>
        )}
      </div>
    </div>
  );
}

function AssignOwnerForm({ config, onChange }: FormProps<{ user_id: string }>) {
  const t = useT();
  const { data: members } = useAssignableMembers(true);
  // A conversa segue a Distribuição de atendimento; esta ação só define o dono do NEGÓCIO.
  const { data: roteamento } = useQuery({
    queryKey: ["settings", "routing"],
    queryFn: () => apiClient.get<{ data: { mode: string } }>("/api/v1/settings/routing"),
    staleTime: 30_000,
  });
  const rodizioLigado = !!roteamento?.data.mode && roteamento.data.mode !== "manual";
  return (
    <div className="space-y-1">
      <Label>{t("Responsável pelo negócio")}</Label>
      <p className="text-xs text-muted-foreground">
        {t("Define quem é dono do negócio. Quem recebe as conversas é decidido em")}{" "}
        <Link href="/app/settings/atendimento" className="font-medium text-primary underline-offset-4 hover:underline">
          {t("Distribuição de atendimento")}
        </Link>
        .
      </p>
      {rodizioLigado ? (
        <p className="text-xs text-amber-700 dark:text-amber-400" data-testid="aviso-rodizio-ligado">
          {t("O rodízio está ligado: a conversa pode ir para outra pessoa, diferente do dono do negócio.")}
        </p>
      ) : null}
      <Select value={config.user_id} onValueChange={(v) => onChange({ user_id: v })}>
        <SelectTrigger>
          <SelectValue placeholder={t("Escolha o atendente")} />
        </SelectTrigger>
        <SelectContent>
          {(members ?? []).map((m) => (
            <SelectItem key={m.user_id} value={m.user_id}>
              {m.full_name ?? m.user_id.slice(0, 8)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/**
 * `create_task` (#1540) — o formulário do lembrete que NÃO vira mensagem.
 *
 * Atribuição nominal (`dono_do_lead`) é o padrão e continua sendo a opção que o
 * operador mantém quando o dono do negócio muda; quem quiser fixar uma pessoa
 * escolhe na lista dos atendentes ativos (mesma lista do `assign_owner`).
 */
function CreateTaskForm({
  config,
  onChange,
}: FormProps<{
  titulo: string;
  vence_em_dias: number;
  vence_as?: string;
  atribuir_a: "dono_do_lead" | "ninguem" | { usuario_id: string };
  prioridade: string;
}>) {
  const t = useT();
  const { data: members } = useAssignableMembers(true);
  const atribuido =
    typeof config.atribuir_a === "object" ? config.atribuir_a.usuario_id : config.atribuir_a;
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <div className="space-y-1 sm:col-span-2">
        <Label>{t("Título da tarefa")}</Label>
        <Input
          value={config.titulo}
          onChange={(e) => onChange({ ...config, titulo: e.target.value })}
          placeholder={t("Ligar para {{contact.name}} sobre {{lead.title}}")}
        />
      </div>
      <div className="space-y-1">
        <Label>{t("Vence em (dias)")}</Label>
        <Input
          type="number"
          min={0}
          max={365}
          value={config.vence_em_dias}
          onChange={(e) => onChange({ ...config, vence_em_dias: Number(e.target.value) })}
        />
      </div>
      <div className="space-y-1">
        <Label>{t("Horário do prazo (opcional)")}</Label>
        <Input
          type="time"
          value={config.vence_as ?? ""}
          onChange={(e) => onChange({ ...config, vence_as: e.target.value || undefined })}
        />
      </div>
      <div className="space-y-1">
        <Label>{t("Prioridade")}</Label>
        <Select value={config.prioridade} onValueChange={(v) => onChange({ ...config, prioridade: v })}>
          <SelectTrigger>
            <SelectValue placeholder={t("Prioridade")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="low">{t("Baixa")}</SelectItem>
            <SelectItem value="medium">{t("Média")}</SelectItem>
            <SelectItem value="high">{t("Alta")}</SelectItem>
            <SelectItem value="urgent">{t("Urgente")}</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1 sm:col-span-2">
        <Label>{t("Atribuir a")}</Label>
        <Select
          value={atribuido}
          onValueChange={(v) =>
            onChange({
              ...config,
              atribuir_a: v === "dono_do_lead" || v === "ninguem" ? v : { usuario_id: v },
            })
          }
        >
          <SelectTrigger>
            <SelectValue placeholder={t("Dono do lead")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="dono_do_lead">{t("Dono do lead")}</SelectItem>
            <SelectItem value="ninguem">{t("Sem responsável")}</SelectItem>
            {(members ?? []).map((m) => (
              <SelectItem key={m.user_id} value={m.user_id}>
                {m.full_name ?? m.user_id.slice(0, 8)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}

function CallWebhookForm({
  config,
  onChange,
}: FormProps<{ url: string; secret?: string; secret_enc?: string; include_owner?: boolean }>) {
  const t = useT();
  // O segredo é write-only: o servidor guarda cifrado (secret_enc) e nunca
  // devolve o valor. Digitar aqui envia `secret` novo; deixar em branco
  // preserva o secret_enc existente no round-trip do editor.
  const hasStoredSecret = Boolean(config.secret_enc) && !config.secret;
  return (
    <div className="space-y-2">
      <div className="space-y-1">
        <Label>{t("Endereço (URL)")}</Label>
        <Input
          type="url"
          value={config.url}
          onChange={(e) => onChange({ ...config, url: e.target.value })}
          placeholder="https://meusistema.com/webhook"
        />
      </div>
      <div className="space-y-1">
        <Label>Segredo (opcional)</Label>
        <Input
          type="password"
          value={config.secret ?? ""}
          onChange={(e) => {
            const next = e.target.value;
            // Digitou algo novo → substitui; limpou → remove o guardado também.
            const { secret_enc: _enc, ...rest } = config;
            onChange(next ? { ...rest, secret: next } : { ...rest, secret: undefined });
          }}
          placeholder={hasStoredSecret ? "•••••••• (definido — digite para trocar)" : "uma senha só sua"}
        />
        <p className="text-xs text-muted-foreground">
          {hasStoredSecret
            ? t("Já existe um segredo guardado com segurança. Digitar aqui substitui; limpar remove.")
            : t("Se preencher, enviaremos uma assinatura para o outro sistema conferir que fomos nós.")}
        </p>
        {/* O guia de quem recebe (#1529). Pelo CAMINHO, em texto, e não link:
            numa instalação de marca própria um link para o repositório de
            origem apareceria para o cliente do revendedor — mesmo precedente
            do UpdatePanel, que aponta o CHANGELOG pelo nome do arquivo. */}
        <p className="text-xs text-muted-foreground">
          {t("Como o outro sistema confere a assinatura e reconhece reenvios: guia de integração em docs/integracao/webhooks-de-saida.md, na documentação do projeto.")}
        </p>
      </div>
      {/* Opt-in do responsável (#1612) — DESLIGADO é o padrão, e a frase diz o
          que muda no corpo: quem lê esta tela é justamente quem vai receber o
          POST. "Incluir" aqui é a mesma palavra do schema (`include_owner`),
          para o rótulo e o campo não parecerem coisas diferentes. */}
      <div className="flex items-center justify-between gap-3 rounded-md border p-3">
        <div className="space-y-0.5">
          <Label>{t("Incluir o responsável no corpo")}</Label>
          <p className="text-xs text-muted-foreground">
            {t(
              "Padrão: o aviso não diz quem atende. Ligue só se o outro sistema precisar do nome da equipe.",
            )}
          </p>
        </div>
        <Switch
          checked={config.include_owner === true}
          onCheckedChange={(v) => onChange({ ...config, include_owner: v ? true : undefined })}
        />
      </div>
    </div>
  );
}

function StartAutomationForm({ config, onChange }: FormProps<{ automation_id: string }>) {
  const t = useT();
  const { data, isLoading } = useAutomationRules();
  const manuais = (data?.data ?? []).filter((r) => r.trigger_event === "automation.manual");

  return (
    <div className="space-y-1">
      <Label>{t("Automação")}</Label>
      <Select value={config.automation_id} onValueChange={(v) => onChange({ automation_id: v })} disabled={isLoading}>
        <SelectTrigger>
          <SelectValue placeholder={t("Escolha uma automação")} />
        </SelectTrigger>
        <SelectContent>
          {manuais.map((r) => (
            <SelectItem key={r.id} value={r.id}>
              {r.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <p className="text-xs text-muted-foreground">
        {t("Só entram automações de início manual. Ela precisa estar ligada para começar.")}
      </p>
    </div>
  );
}

/**
 * `apply_task_plan` (#1752) — o seletor dos planos CADASTRADOS.
 *
 * A lista vem da MESMA rota que a tela Tarefas › Planos grava
 * (`settings/task-plans`), e é o motor quem a filtra: o que aparece aqui é
 * exatamente o que `lib/tarefas/plano.ts` aplicaria. Um `plano_id` escrito à
 * mão (regra criada pela API) morreria como `plano_nao_encontrado` em cada
 * disparo — o seletor existe para que isso só aconteça se o plano for apagado
 * DEPOIS de a regra estar pronta.
 */
function ApplyTaskPlanForm({ config, onChange }: FormProps<{ plano_id: string }>) {
  const t = useT();
  const { data, isLoading } = useQuery({
    queryKey: ["settings", "task-plans"],
    queryFn: async () =>
      (
        await apiClient.get<{ data: { planos: PlanoDeTarefas[] } }>(
          "/api/v1/settings/task-plans",
        )
      ).data,
  });
  const planos = data?.planos ?? [];

  return (
    <div className="space-y-1">
      <Label>{t("Plano de tarefa")}</Label>
      <Select
        value={config.plano_id}
        onValueChange={(v) => onChange({ plano_id: v })}
        disabled={isLoading}
      >
        <SelectTrigger>
          <SelectValue placeholder={t("Escolha um plano cadastrado")} />
        </SelectTrigger>
        <SelectContent>
          {planos.map((p) => (
            <SelectItem key={p.id} value={p.id}>
              {p.nome}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {/* Carregando não diz nada: a frase abaixo só é verdade quando a lista
          JÁ chegou, e um aviso de "nenhum plano" durante o carregamento ensina
          o operador a desistir antes de a resposta chegar. */}
      {isLoading ? null : planos.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          {t("Nenhum plano cadastrado ainda. Cadastre em Tarefas › Planos.")}
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">
          {t(
            "Cada aplicação cria as tarefas do plano na ordem e não duplica — a marca da aplicação é a prova.",
          )}
        </p>
      )}
    </div>
  );
}

/** Aguardar: um prazo OU uma hora do dia — um dos dois. */
function WaitForm({ config, onChange }: FormProps<{ minutes?: number; until_time?: string }>) {
  const t = useT();
  const porHora = config.until_time !== undefined;
  const unidade = config.minutes !== undefined && config.minutes % 1440 === 0 ? 1440 : config.minutes !== undefined && config.minutes % 60 === 0 ? 60 : 1;
  const valor = config.minutes !== undefined ? config.minutes / unidade : "";
  return (
    <div className="space-y-3">
      <Select
        value={porHora ? "hora" : "prazo"}
        onValueChange={(v) => onChange(v === "hora" ? { until_time: "09:00" } : { minutes: 60 })}
      >
        <SelectTrigger aria-label={t("Tipo de espera")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="prazo">{t("Esperar um prazo")}</SelectItem>
          <SelectItem value="hora">{t("Esperar até uma hora do dia")}</SelectItem>
        </SelectContent>
      </Select>
      {porHora ? (
        <div className="w-40 space-y-1">
          <Label htmlFor="espera-hora">{t("Até as")}</Label>
          <Input
            id="espera-hora"
            type="time"
            value={config.until_time}
            onChange={(e) => onChange({ until_time: e.target.value })}
          />
          <p className="text-xs text-muted-foreground">{t("No fuso da organização; se a hora já passou hoje, vale a de amanhã.")}</p>
        </div>
      ) : (
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-32 space-y-1">
            <Label htmlFor="espera-valor">{t("Esperar")}</Label>
            <Input
              id="espera-valor"
              type="number"
              min={1}
              value={valor}
              onChange={(e) => onChange({ minutes: Math.max(1, Math.round(Number(e.target.value) || 1)) * unidade })}
            />
          </div>
          <div className="w-36 space-y-1">
            <Label>{t("Unidade")}</Label>
            <Select
              value={String(unidade)}
              onValueChange={(u) => onChange({ minutes: Math.max(1, Number(valor) || 1) * Number(u) })}
            >
              <SelectTrigger aria-label={t("Unidade")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="1">{t("minutos")}</SelectItem>
                <SelectItem value="60">{t("horas")}</SelectItem>
                <SelectItem value="1440">{t("dias")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      )}
    </div>
  );
}

function WaitForReplyForm({ config, onChange }: FormProps<{ timeout_minutes: number; save_to?: string }>) {
  const t = useT();
  const unidade = config.timeout_minutes % 1440 === 0 ? 1440 : config.timeout_minutes % 60 === 0 ? 60 : 1;
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        {t("A automação para aqui até o cliente responder. Se ele não responder no prazo, ela segue sem a resposta. Nas ações seguintes, use «Só se» para tratar cada caso.")}
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-32 space-y-1">
          <Label htmlFor="resposta-prazo">{t("Esperar até")}</Label>
          <Input
            id="resposta-prazo"
            type="number"
            min={1}
            value={config.timeout_minutes / unidade}
            onChange={(e) =>
              onChange({ ...config, timeout_minutes: Math.max(1, Math.round(Number(e.target.value) || 1)) * unidade })
            }
          />
        </div>
        <div className="w-36 space-y-1">
          <Label>{t("Unidade")}</Label>
          <Select
            value={String(unidade)}
            onValueChange={(u) => onChange({ ...config, timeout_minutes: (config.timeout_minutes / unidade) * Number(u) })}
          >
            <SelectTrigger aria-label={t("Unidade")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="1">{t("minutos")}</SelectItem>
              <SelectItem value="60">{t("horas")}</SelectItem>
              <SelectItem value="1440">{t("dias")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
    </div>
  );
}

function FinishForm({ config, onChange }: FormProps<{ outcome: "converted" | "exhausted" | "custom" }>) {
  const t = useT();
  return (
    <div className="space-y-1">
      <Label>{t("Como terminou")}</Label>
      <Select value={config.outcome} onValueChange={(v) => onChange({ outcome: v as typeof config.outcome })}>
        <SelectTrigger aria-label={t("Como terminou")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="converted">{t("Deu certo (converteu)")}</SelectItem>
          <SelectItem value="exhausted">{t("Sem resultado (esgotou as tentativas)")}</SelectItem>
          <SelectItem value="custom">{t("Encerrada")}</SelectItem>
        </SelectContent>
      </Select>
      <p className="text-xs text-muted-foreground">{t("O que vem depois desta ação não roda. O desfecho aparece no Histórico.")}</p>
    </div>
  );
}

export function ActionConfigForm({
  action,
  onChange,
}: {
  action: ActionItem;
  onChange: (next: ActionItem) => void;
}) {
  switch (action.type) {
    case "create_or_move_lead":
      return (
        <CreateOrMoveLeadForm
          config={action.config}
          onChange={(config) => onChange({ type: action.type, config })}
        />
      );
    case "send_whatsapp_message":
      return (
        <SendWhatsappForm
          config={action.config}
          onChange={(config) => onChange({ type: action.type, config })}
        />
      );
    case "send_ai_message":
      return (
        <SendAiMessageForm
          config={action.config}
          onChange={(config) => onChange({ type: action.type, config })}
        />
      );
    case "add_tag":
      return (
        <AddTagForm
          config={action.config}
          onChange={(config) => onChange({ type: action.type, config })}
        />
      );
    case "assign_owner":
      return (
        <AssignOwnerForm
          config={action.config}
          onChange={(config) => onChange({ type: action.type, config })}
        />
      );
    case "call_webhook":
      return (
        <CallWebhookForm
          config={action.config}
          onChange={(config) => onChange({ type: action.type, config })}
        />
      );
    case "start_automation":
      return (
        <StartAutomationForm
          config={action.config}
          onChange={(config) => onChange({ type: action.type, config })}
        />
      );
    case "create_task":
      return (
        <CreateTaskForm
          config={action.config}
          onChange={(config) => onChange({ type: action.type, config })}
        />
      );
    case "apply_task_plan":
      return (
        <ApplyTaskPlanForm
          config={action.config}
          onChange={(config) => onChange({ type: action.type, config })}
        />
      );
    case "wait":
      return <WaitForm config={action.config} onChange={(config) => onChange({ type: action.type, config })} />;
    case "wait_for_reply":
      return <WaitForReplyForm config={action.config} onChange={(config) => onChange({ type: action.type, config })} />;
    case "finish":
      return <FinishForm config={action.config} onChange={(config) => onChange({ type: action.type, config })} />;
  }
}
